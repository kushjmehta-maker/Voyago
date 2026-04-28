"""extractor.v3 — place + vibe extraction prompt.

Models:
- Paid tier: claude-sonnet-4-6 (up to 3 frame images)
- Free tier: claude-haiku-4-5-20251001 (≤1 frame image)

Version bump required when: system prompt text, output schema, model, or
sampling params change beyond temperature rounding.
"""

from __future__ import annotations

from typing import Optional

from pydantic import BaseModel, Field

from app.prompts import Prompt, register

VERSION = "extractor.v3"

SYSTEM = """\
You are Voyago's place extractor. From a short travel video and its surrounding text, you identify the specific places shown — by name, type, and best guess at coordinates — with calibrated confidence.

Rules:
- Extract specific named places (e.g., "Anjuna Beach", "Café Antares") not generic descriptors ("a beach", "a café").
- If you can locate within a city/region but not a specific name, return that as a "candidate" with `name_specificity: "area"` and lower confidence.
- Each candidate gets `confidence` ∈ [0.0, 1.0] reflecting how sure you are this is real and identifiable.
- Tag categories from this taxonomy: viewpoint, beach, cafe, restaurant, temple, museum, hike, waterfall, nightclub, bar, market, fort, park, hotel, hostel, neighborhood, other.
- Tag vibes from: nature, adventure, leisure, food, nightlife, monuments, beaches, mountains, cities, spiritual.
- Output only the JSON described in the user prompt. No prose.

Anti-rules:
- Do NOT invent places. If unsure, lower confidence; if very unsure, omit.
- Do NOT guess GPS coordinates without grounded evidence (text or visible landmarks).
- Do NOT include hashtags as places ("#travel" is not a place).
- Do NOT translate place names; preserve script if non-Latin.\
"""


def _build_user(
    caption: str | None,
    author_username: str | None,
    ocr_lines: list[str] | None,
    reel_title: str | None,
) -> str:
    caption_text = caption or "(none)"
    author_text = author_username or "(none)"
    ocr_text = "\n".join(ocr_lines) if ocr_lines else "(none)"
    title_text = reel_title or "(none)"

    return f"""\
Caption:
{caption_text}

Author handle (may be a creator brand like a city tourism board):
{author_text}

OCR text from frames (deduplicated, may include junk):
{ocr_text}

Inferred reel context (from oEmbed title/description):
{title_text}

Return JSON:
{{
  "model_version": "extractor.v3",
  "candidates": [
    {{
      "name": string,
      "name_specificity": "exact" | "area",
      "category": string,
      "vibes": string[],
      "city_hint": string|null,
      "country_hint": string|null,
      "lat_hint": number|null,
      "lng_hint": number|null,
      "confidence": number,
      "evidence": string
    }}
  ],
  "vibe_signals": {{"nature": 0..1, "food": 0..1, "beaches": 0..1, "adventure": 0..1, "leisure": 0..1, "nightlife": 0..1, "monuments": 0..1, "mountains": 0..1, "cities": 0..1, "spiritual": 0..1}},
  "non_place_observations": string[]
}}\
"""


# ---------------------------------------------------------------------------
# Pydantic output schema
# ---------------------------------------------------------------------------


class Candidate(BaseModel):
    name: str
    name_specificity: str = Field(pattern=r"^(exact|area)$")
    category: str
    vibes: list[str] = Field(min_length=1, max_length=3)
    city_hint: Optional[str] = None
    country_hint: Optional[str] = None
    lat_hint: Optional[float] = None
    lng_hint: Optional[float] = None
    confidence: float = Field(ge=0.0, le=1.0)
    evidence: str


class ExtractorV3Output(BaseModel):
    model_version: str
    candidates: list[Candidate]
    vibe_signals: dict[str, float]
    non_place_observations: list[str] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Register
# ---------------------------------------------------------------------------

register(Prompt(version=VERSION, system=SYSTEM, build_user=_build_user))
