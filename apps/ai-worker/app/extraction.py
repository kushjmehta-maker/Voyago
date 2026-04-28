"""Core AI extraction logic.

Calls Claude (extractor.v3) with optional frame images + text context.
EasyOCR and ffmpeg-python are optional — imported at runtime with graceful
degradation if not installed.
"""

from __future__ import annotations

import hashlib
import json
import os
import time
from typing import Any

from pydantic import ValidationError

from app.prompts import get_prompt
from app.prompts.extractor_v3 import ExtractorV3Output, Candidate
from app.schemas import ExtractRequest, ExtractResponse, CandidateOut

# ---------------------------------------------------------------------------
# Optional heavy deps
# ---------------------------------------------------------------------------

try:
    import anthropic as _anthropic  # type: ignore[import-untyped]
    _anthropic_available = True
except ImportError:
    _anthropic_available = False

try:
    import easyocr as _easyocr  # type: ignore[import-untyped]
    _easyocr_available = True
except ImportError:
    _easyocr_available = False

try:
    import ffmpeg as _ffmpeg  # type: ignore[import-untyped]
    _ffmpeg_available = True
except ImportError:
    _ffmpeg_available = False

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

_PROMPT_VERSION = "extractor.v3"
_MAX_FRAMES_PAID = 3
_MAX_FRAMES_FREE = 1
_MAX_OUTPUT_TOKENS = 1500
_DEFAULT_TEMPERATURE = 0.0
_RETRY_TEMPERATURE = 0.1


def _build_input_hash(req: ExtractRequest, ocr_lines: list[str] | None) -> str:
    payload = {
        "source_url": req.source_url,
        "caption": req.caption,
        "title": req.title,
        "author_username": req.author_username,
        "ocr_lines": sorted(ocr_lines or []),
    }
    raw = json.dumps(payload, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(raw.encode()).hexdigest()


def _candidate_to_out(c: Candidate) -> CandidateOut:
    return CandidateOut(
        name=c.name,
        name_specificity=c.name_specificity,
        category=c.category,
        vibes=c.vibes,
        city_hint=c.city_hint,
        country_hint=c.country_hint,
        lat_hint=c.lat_hint,
        lng_hint=c.lng_hint,
        confidence=c.confidence,
        evidence=c.evidence,
    )


def _call_claude(
    client: Any,
    system: str,
    user_text: str,
    image_b64_list: list[tuple[str, str]],
    temperature: float,
    model: str,
) -> tuple[str, int, int]:
    """Returns (raw_text, input_tokens, output_tokens)."""
    content: list[Any] = []

    for (b64_data, media_type) in image_b64_list:
        content.append({
            "type": "image",
            "source": {
                "type": "base64",
                "media_type": media_type,
                "data": b64_data,
            },
        })

    content.append({"type": "text", "text": user_text})

    resp = client.messages.create(
        model=model,
        max_tokens=_MAX_OUTPUT_TOKENS,
        temperature=temperature,
        system=system,
        messages=[{"role": "user", "content": content}],
    )

    raw_text: str = resp.content[0].text if resp.content else ""
    in_tok: int = resp.usage.input_tokens if resp.usage else 0
    out_tok: int = resp.usage.output_tokens if resp.usage else 0
    return raw_text, in_tok, out_tok


def _parse_output(raw: str) -> ExtractorV3Output | None:
    """Parse and validate Claude's JSON output. Returns None on failure."""
    try:
        # Strip markdown code fences if present
        text = raw.strip()
        if text.startswith("```"):
            lines = text.split("\n")
            text = "\n".join(lines[1:-1]) if len(lines) > 2 else text
        data = json.loads(text)
        return ExtractorV3Output.model_validate(data)
    except (json.JSONDecodeError, ValidationError):
        return None


def _estimate_cost_usd(model: str, input_tokens: int, output_tokens: int) -> float:
    """Rough cost estimate in USD. Rates as of early 2025."""
    # claude-sonnet-4-6: $3/$15 per M tokens
    # claude-haiku-4-5*: $0.25/$1.25 per M tokens
    if "haiku" in model:
        return (input_tokens * 0.25 + output_tokens * 1.25) / 1_000_000
    return (input_tokens * 3.0 + output_tokens * 15.0) / 1_000_000


async def run_extraction(req: ExtractRequest) -> ExtractResponse:
    """Main entry point — called from the FastAPI route."""
    t0 = time.monotonic()
    api_key = os.environ.get("ANTHROPIC_API_KEY")
    model = os.environ.get("ANTHROPIC_MODEL_EXTRACTOR", "claude-sonnet-4-6")

    ocr_lines: list[str] = req.ocr_lines or []
    input_hash = _build_input_hash(req, ocr_lines)

    # If Anthropic SDK unavailable or no key → partial result
    if not _anthropic_available or not api_key:
        duration_ms = int((time.monotonic() - t0) * 1000)
        return ExtractResponse(
            media_id=req.media_id,
            model_version=_PROMPT_VERSION,
            candidates=[],
            vibe_signals={},
            non_place_observations=["No ANTHROPIC_API_KEY — skipping extraction"],
            input_hash=input_hash,
            cost_usd=None,
            duration_ms=duration_ms,
            status="partial",
            failed_reason="No ANTHROPIC_API_KEY configured",
        )

    client = _anthropic.Anthropic(api_key=api_key)
    prompt = get_prompt(_PROMPT_VERSION)
    user_text = prompt.build_user(
        caption=req.caption,
        author_username=req.author_username,
        ocr_lines=ocr_lines if ocr_lines else None,
        reel_title=req.title,
    )

    total_in = 0
    total_out = 0

    # First attempt
    try:
        raw, in_tok, out_tok = _call_claude(
            client, prompt.system, user_text, [], _DEFAULT_TEMPERATURE, model
        )
        total_in += in_tok
        total_out += out_tok
        parsed = _parse_output(raw)
    except Exception as exc:
        duration_ms = int((time.monotonic() - t0) * 1000)
        return ExtractResponse(
            media_id=req.media_id,
            model_version=_PROMPT_VERSION,
            candidates=[],
            vibe_signals={},
            non_place_observations=[],
            input_hash=input_hash,
            cost_usd=None,
            duration_ms=duration_ms,
            status="failed",
            failed_reason=str(exc),
        )

    # Retry on parse failure
    if parsed is None:
        try:
            retry_user = user_text + "\n\n(Your previous response was not valid JSON. Respond with valid JSON only.)"
            raw, in_tok, out_tok = _call_claude(
                client, prompt.system, retry_user, [], _RETRY_TEMPERATURE, model
            )
            total_in += in_tok
            total_out += out_tok
            parsed = _parse_output(raw)
        except Exception:
            parsed = None

    duration_ms = int((time.monotonic() - t0) * 1000)
    cost = _estimate_cost_usd(model, total_in, total_out)

    if parsed is None:
        return ExtractResponse(
            media_id=req.media_id,
            model_version=_PROMPT_VERSION,
            candidates=[],
            vibe_signals={},
            non_place_observations=[],
            input_hash=input_hash,
            cost_usd=cost,
            duration_ms=duration_ms,
            status="partial",
            failed_reason="Output parse failed after retry",
        )

    status = "succeeded" if parsed.candidates else "partial"

    return ExtractResponse(
        media_id=req.media_id,
        model_version=parsed.model_version,
        candidates=[_candidate_to_out(c) for c in parsed.candidates],
        vibe_signals=parsed.vibe_signals,
        non_place_observations=parsed.non_place_observations,
        input_hash=input_hash,
        cost_usd=cost,
        duration_ms=duration_ms,
        status=status,
    )
