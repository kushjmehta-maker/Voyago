# 09 — Voyago AI Prompts

> Versioned prompts used by the AI worker, itinerary engine, and personalization service. Treat these as source code: changes go through PR review, get a version bump, and are eval'd before rollout.

## Models we use

| Use | Model | Why |
|---|---|---|
| Place extraction (vision + reasoning) | `claude-sonnet-4-6` | Best vision + structured output; primary cost driver |
| Personalization re-ranking | `claude-haiku-4-5-20251001` | Cheap, fast, sufficient quality |
| Trip title + summary generation | `claude-haiku-4-5-20251001` | Cheap |
| Free-tier extraction (cost-controlled) | `claude-haiku-4-5-20251001` | Acceptable quality with caption + OCR; vision optional |
| Embeddings (place dedup, search) | `voyage-large-2` (Voyage AI) | Cheap, multilingual, India-text aware |

Model strings live in env vars (`ANTHROPIC_MODEL_EXTRACTOR`, `ANTHROPIC_MODEL_RANKER`, etc.). Code never hardcodes.

## Prompt versioning rules

- Each named prompt has a version string: `extractor.v3`, `summarizer.v1`, etc.
- The version is logged on every call in `ai_extractions.model_version` (or equivalent table).
- Version bumps are mandatory whenever prompt text or schema changes.
- Eval suite (`apps/ai-worker/eval/`) runs before merging a version bump.
- Old versions stay readable in the file for 1 release.

## Eval harness (in brief)

`apps/ai-worker/eval/cases/` contains JSON fixtures: input media (reel URL or stub), expected place candidates, expected vibes. `pnpm ai:eval` runs:
- `extractor.vN` against all cases.
- Reports: precision/recall on candidates, confidence calibration, cost per case.

We don't ship a prompt that's measurably worse on the eval set. We do ship prompts that are slightly worse but materially cheaper if cost matters more for that tier.

## Prompts

### `extractor.v3` — place + vibe extraction

**Used by**: `apps/ai-worker/app/extraction.py` for both Sonnet (paid) and Haiku (free) variants. Vision parts are skipped when no frames are sampled.

**System prompt**:
```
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
- Do NOT translate place names; preserve script if non-Latin.
```

**User prompt template** (Python f-string in `apps/ai-worker/app/prompts/extractor_v3.py`):
```
Caption:
{caption_or_empty}

Author handle (may be a creator brand like a city tourism board):
{author_username_or_empty}

OCR text from frames (deduplicated, may include junk):
{ocr_lines_or_empty}

Inferred reel context (from oEmbed title/description):
{reel_title_or_empty}

[Up to 3 frame images attached if present]

Return JSON:
{
  "model_version": "extractor.v3",
  "candidates": [
    {
      "name": string,
      "name_specificity": "exact" | "area",
      "category": string,
      "vibes": string[],          // 1-3 vibes
      "city_hint": string|null,
      "country_hint": string|null,  // ISO-2 or null
      "lat_hint": number|null,
      "lng_hint": number|null,
      "confidence": number,        // 0..1, calibrated
      "evidence": string           // 1-sentence why
    }
  ],
  "vibe_signals": { "nature": 0..1, "food": 0..1, ... },  // overall reel vibe
  "non_place_observations": string[]  // optional notes for debugging
}
```

**Output validation**: Pydantic schema in `extraction_v3.py`. We reject any malformed output and retry once with `temperature=0.1` (we use `temperature=0` by default). Second failure → mark extraction `partial`.

**Failure modes the model is allowed**:
- Empty `candidates` array if nothing extractable. We don't punish this.
- Lower-than-0.5 confidence for vague reels — downstream filters drop these.

**Cost guardrails**:
- Default max output tokens 1500.
- If frames present, max 3 images per call (1024x1024 each).
- If running Haiku variant, vision images limited to 1 (or 0 if caption is rich).

### `extractor.v3.haiku` — cheap variant

Same system prompt as Sonnet variant, but:
- Single frame image (or none).
- Caption + OCR weighted higher.
- We accept ~10pp lower precision for ~70% lower cost.

### `summarizer.v1` — trip title + cover summary

**Used by**: `services/trip/src/auto-title.ts` after itinerary generation if user hasn't named the trip.

**System**:
```
You write short, evocative trip titles and one-line summaries. India-friendly, Gen-Z casual but not corny. 4-7 words for titles. 12-18 words for summaries.

Rules:
- Use city names if singular city; broader region label otherwise (e.g., "Konkan Coast").
- Reference the dominant vibe in the summary.
- Avoid clichés ("hidden gem", "wanderlust", "must-visit", "off the beaten path").
- Always present-tense and second-person friendly.
```

**User template**:
```
Destination: {destination}
Dates: {start_date} to {end_date} ({days} days)
Top vibes: {top_vibes}
Top categories: {top_categories}
Top 5 places: {top_places}

Return JSON:
{
  "title": string,
  "summary": string,
  "model_version": "summarizer.v1"
}
```

### `personalization-rank.v2` — re-ranking explanation strings

We do not re-rank with an LLM (that's the deterministic formula in `personalization-service`). We use the LLM to produce **human reasons** for why a place was chosen, surfaced in the UI ("why this fits your trip" bullets).

**Used by**: `services/personalization/src/explain.ts`. Called only on top-N results (e.g., top 5 per day) to keep cost down.

**System**:
```
You generate one short reason ("8-12 words, second person, present tense") for why a place was selected for a user's trip, given the score breakdown and user's vibes.

Rules:
- Don't say "AI" or "algorithm".
- Don't repeat phrases across reasons in the same trip.
- Lead with the strongest signal (the highest-weight component).
- Plain English, no buzzwords.
```

**User template**:
```
Place: {place_name} ({primary_category})
User vibes: {user_vibes}
Score breakdown: {breakdown_json}

Return JSON: { "reason": string, "model_version": "personalization-rank.v2" }
```

### `stay-reasons.v1` — stay recommendation reasons

Same shape as `personalization-rank.v2` but tuned for stays:
```
You explain why a stay was suggested for a trip, in 8-14 words. Reference proximity, vibe, or budget when those are the strongest signals.
```

### `extraction-recovery.v1` — when extraction fails or returns 0 candidates

We try a softer, narrower prompt before declaring failure:

**System**:
```
A previous extraction returned no specific places. Look again. If there is no specific named place, output one or two area-level candidates (e.g., "South Goa beaches", "Old Manali") with low confidence — not zero candidates. Only output zero candidates if the reel is clearly not about travel.
```

User template same as `extractor.v3`.

If this also returns 0 candidates → we mark `partial` with note "non-travel reel".

### `category-classifier.v1` — used during enrichment for unknown places

Sometimes Google Places gives us a place but a generic type. We use the LLM to map free-text into our taxonomy.

**System**:
```
Map the input description to exactly one of: viewpoint, beach, cafe, restaurant, temple, museum, hike, waterfall, nightclub, bar, market, fort, park, hotel, hostel, neighborhood, other. Reply with only the category slug.
```

User: `"{place_name} — {google_types_csv} — {short_description}"`.

Output: single token. If not in the taxonomy, default to `other`.

### `caption-translator.v1` — for non-English captions (V2)

We don't ship translation in V1. V2 prompt placeholder:
```
Translate this travel reel caption to English while preserving place names verbatim. Output JSON: { "english": string, "preserved_terms": string[] }.
```

## Prompt deployment

- Prompts live alongside code in `apps/ai-worker/app/prompts/`.
- Each named prompt is a Python module with: the system string, the user template function, the Pydantic output schema, and a `version` constant.
- Importing from `prompts/__init__.py` exports a registry: `prompts.get('extractor.v3')`.

## Logging and observability

Every LLM call logs:
- `prompt_version`
- `model`
- `input_tokens`, `output_tokens`
- `cost_usd`
- `duration_ms`
- `cache_hit` (when we used cached extraction)
- `correlation_id` linking back to the originating HTTP request

Aggregate dashboard in Grafana ("AI Pipeline"):
- Cost per prompt version per day.
- Avg confidence per prompt version.
- Failure rate per prompt version.
- p95 latency per prompt version.

## Safety + content filtering

- Anthropic safety filters are on by default; we do not lower them.
- Reels that produce repeatedly unsafe content trigger an internal flag; manual review.
- We never log full reel transcripts (PII risk if a user filmed a friend's home, etc.).
- Frame images are kept on AI worker disk for 24h max, then deleted.

## When to bump a version

Bump version when **any** of the following changes:
1. The system prompt text changes by more than whitespace.
2. The output schema changes.
3. The model is swapped for a meaningfully different one.
4. Sampling params change beyond `temperature` rounding.

Don't bump on:
- Logging-only changes.
- Pure refactors (extracting helper functions).

## Caching strategy

- **Per-URL extraction cache** (Postgres): if `input_hash` matches a `succeeded` `ai_extractions` row, reuse — saves 100% of LLM cost.
- **Per-place reasoning cache** (Redis, 7-day TTL): for `personalization-rank.v2` and `stay-reasons.v1`, cache by `(prompt_version, place_id, user_vibes_sorted, score_bucket)`.
- **Per-category classification cache** (Redis): cheap, but also cheap to call; only cache if Google quota is the binding constraint.

## Failure handling for LLM calls

- 1 retry on 5xx with exponential backoff.
- Schema parse failure: 1 retry with temperature 0.1 + a "your previous response was not valid JSON" instruction.
- Anthropic 429: retry once after the `retry-after` header.
- Anthropic 4xx (other): don't retry. Surface as failure.
- Total budget per extraction: $0.20. Hit it → fail fast.

## Eval cases (initial seed)

We commit ~50 reels to `apps/ai-worker/eval/cases/` covering:
- 10 Goa reels (varying creators, languages, complexity).
- 10 Manali / Himachal.
- 5 Coorg / Karnataka.
- 5 Kerala (Munnar, Alleppey).
- 5 Rajasthan.
- 5 international (Bali, Bangkok, etc.).
- 5 edge cases: lifestyle reels mistakenly tagged travel, food reels at home, group selfie reels.
- 5 multi-place reels (4+ named places in 60 seconds).

Each case is `{ url_or_stub, ground_truth_candidates, ground_truth_vibes }`. Adding new failures from production to eval is part of the bug-fix workflow.

## Examples (ground truth → expected output)

### Example 1 — Goa, mid-difficulty
Input:
- Caption: "weekend in Goa 🌴 anjuna · vagator · curlies"
- OCR: `"vagator beach"`, `"sunset point"`, `"curlies bar"`
- Frames: beach + sunset.

Expected:
```json
{
  "candidates": [
    {"name": "Anjuna Beach", "name_specificity": "exact", "category": "beach", "vibes": ["beaches","leisure"], "city_hint": "Goa", "country_hint": "IN", "confidence": 0.9, "evidence": "Caption mentions 'anjuna'."},
    {"name": "Vagator Beach", "name_specificity": "exact", "category": "beach", "vibes": ["beaches","leisure"], "city_hint": "Goa", "country_hint": "IN", "confidence": 0.9, "evidence": "OCR: 'vagator beach'."},
    {"name": "Curlies", "name_specificity": "exact", "category": "bar", "vibes": ["nightlife"], "city_hint": "Goa", "country_hint": "IN", "confidence": 0.85, "evidence": "Caption + OCR both mention 'curlies'."}
  ],
  "vibe_signals": {"beaches":0.9,"leisure":0.6,"nightlife":0.4}
}
```

### Example 2 — pure vibe reel, low value
Input:
- Caption: "Friday mood ✈️ #travel #wanderlust"
- OCR: `"#blessed"`
- Frames: blurry sky.

Expected: `candidates: []`, `non_place_observations: ["No specific places identifiable"]`.

### Example 3 — multi-language Kerala
Input:
- Caption: "munnar tea hills ☕ 🌿 — best stay was at Spice Tree"
- OCR: `"munnar"`, `"spice tree"`, `"echo point"`.

Expected:
```json
{
  "candidates": [
    {"name":"Munnar","name_specificity":"area","category":"neighborhood","vibes":["nature","mountains"],"confidence":0.9,...},
    {"name":"Echo Point Munnar","name_specificity":"exact","category":"viewpoint","vibes":["nature"],"confidence":0.8,...},
    {"name":"Spice Tree (Munnar)","name_specificity":"exact","category":"hotel","vibes":["leisure","nature"],"confidence":0.75,...}
  ]
}
```

## Calibration check

After every 1,000 extractions in production, we sample 50 and compare extracted candidates vs Google Places resolution + manual spot check. We compute:
- Precision (of high-confidence candidates, what % matched real places).
- Recall (of obvious places in the reel, what % we caught).
- Confidence calibration (does 0.8 confidence match an 80% hit rate?).

Findings feed back into the eval set + a possible prompt version bump.

## Non-prompt AI choices we make

- Frame sampling: 8 frames evenly spaced for ≤60s videos; 12 frames for longer. Add the title-card frame (first 0.5s) explicitly.
- OCR: EasyOCR for IN languages + English; Tesseract fallback.
- Embeddings (Voyage): used for place de-duplication via cosine similarity > 0.92 threshold.

## Prompt change checklist

- [ ] Bump version (system prompt, user template, output schema, model).
- [ ] Update `prompts/__init__.py` registry.
- [ ] Add to `apps/ai-worker/eval/`.
- [ ] Run `pnpm ai:eval` — must not regress on the eval set.
- [ ] Review: cost change ≤ +20% unless we accept the trade-off.
- [ ] Update this doc with a one-line note in the version's section.
- [ ] PR title: `feat(ai): bump <prompt> to vN — <reason>`.
