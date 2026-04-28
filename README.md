# Voyago — Master Blueprint

> Reels in. Trips out. India-first. Built by one founder + Claude Code.

## The 30-second pitch

Gen-Z and millennials discover travel through Instagram and YouTube reels — they save dozens for any given destination. Then trip planning hits and those reels are scattered across DMs, saves, and screenshots. Hours of stitching together "wait, where was that café?" follow.

**Voyago** is the bridge. Drop the reel links into a trip, pick your vibe (nature / adventure / leisure / monuments / food / nightlife), tell us when and how long, and you get a day-by-day itinerary with the right places clustered, optimized routes, stays that match your budget and vibe, and one-tap booking. Edit collaboratively with whoever's coming on the trip. We take an affiliate cut on stays and activities, and charge for advanced features.

## Why now

1. **Reel-driven discovery is the dominant travel inspiration channel** for under-35s. Instagram saves and YouTube watch-later are full of places people will never visit because planning is friction.
2. **LLMs + vision models are now cheap enough** to extract places from short videos at unit economics that work (~₹3-8 per reel processed).
3. **India travel is structurally undermarketed for tooling** — MakeMyTrip and Booking dominate booking, but planning is still spreadsheets, Notion, and group chats. The booking layer is consolidating; the planning layer is wide open.
4. **Affiliate rails are mature** — MakeMyTrip, Booking.com, Agoda, GetYourGuide all pay 4-15% per booking. We don't need to be a marketplace; we need to be the destination of the search.

## The wedge

**Solo, time-poor, reel-saving traveler aged 22-35** who is planning a 3-7 day trip in India in the next 60 days, has saved 5+ travel reels, and currently uses 2-4 separate tools (Notes, Maps, Booking, group chat) to plan.

We win them with: under 60 seconds from "I have these reels" to "here's a draft itinerary I can edit". Nothing else in the market does this. Wanderlog is closest but doesn't ingest reels, requires manual entry, and has no India-first stay/activity catalog.

## Business model

| Tier | Price (India) | What you get |
|---|---|---|
| **Free** | ₹0 | 3 itineraries lifetime, basic AI, standard recs, view-only collab |
| **Voyago+** | ₹299/mo or ₹2,499/yr | Unlimited itineraries, advanced personalization, smart routing, real-time collab, premium stay ranking, priority queue |
| **Voyago Pro** | ₹999/mo (post-launch tier) | Everything + group features (split costs, RSVP), expense tracking, priority support |

Plus affiliate revenue on every booking made through the app (4-15% take rate, blended ~6%).

**Unit economics target by month 12** (see `docs/01_BUSINESS_PLAN.md` for the model):
- ARPU (blended free+paid): ₹85/mo
- Subscriber conversion: 4% of MAU
- Affiliate attach rate: 22% of trips with at least one booking
- Average affiliate revenue per booking trip: ₹420
- CAC: ₹35-60 (organic-led, see GTM)
- LTV: ₹1,400
- Gross margin: 78% blended

## Architecture in one paragraph

Modular monolith with **microservice-shaped boundaries**. One Fastify API deploys all 13 service modules (`auth`, `trip`, `media`, `ai-extraction`, `place-enrichment`, `personalization`, `itinerary-engine`, `routing`, `stay`, `collaboration`, `booking`, `notification`). Modules talk through typed module APIs in TypeScript and through BullMQ queues for async work. A separate Python worker (FastAPI + Celery) handles the heavy AI extraction (frame sampling, OCR, vision, LLM calls). Postgres + Redis on Supabase + Upstash. Real-time collaboration uses Supabase Realtime (no custom WebSocket infra at launch). Each service module has its own folder, tests, and clean public surface — when one outgrows the monolith, we extract it to its own deploy without rewriting any caller.

## Build phases (the spine)

| Phase | Name | What unlocks at end of phase |
|---|---|---|
| 1 | Monorepo Foundation | `pnpm dev` starts API + web + mobile; CI green |
| 2 | Auth & Users | OTP login works on iOS, Android, web |
| 3 | Trip Core Domain | User can manually create + edit a draft trip |
| 4 | Media Ingestion Pipeline | Pasting a reel link queues a job and stores metadata |
| 5 | AI Extraction Service | Job produces a list of place candidates with confidence scores |
| 6 | Place Enrichment | Candidates resolve to real places with photos, hours, geo |
| 7 | Personalization Engine | User vibe + signals influence ranking |
| 8 | Itinerary Generation | Draft trip auto-fills with day-by-day plan from reels — **MVP launches here** |
| 9 | Routing Engine | Day plans are time-optimized with travel windows |
| 10 | Stay Recommendations | Stays appear with affiliate links — **revenue starts** |
| 11 | Real-time Collaboration | Friends edit the same trip live |
| 12 | Booking & Affiliate Tracking | Conversions tracked end-to-end |
| 13 | Observability & Hardening | Production-grade logs, traces, SLOs |

Each phase has migrations, file tree, env template, run instructions, and a manual test checklist in `docs/06_PHASES.md`.

## What's in `docs/`

| File | Purpose |
|---|---|
| `01_BUSINESS_PLAN.md` | Market sizing, model, projections, partnerships, fundraising posture |
| `02_PRODUCT_SPEC.md` | Every screen + state, user flows, copy, empty states, onboarding |
| `03_ARCHITECTURE.md` | System design, module boundaries, data flows, scaling thresholds |
| `04_DATABASE.md` | Every table with SQL, RLS policies, indexes, seed data |
| `05_API_CONTRACTS.md` | Every endpoint with request/response Zod schema, errors, examples |
| `06_PHASES.md` | The 13-phase build plan, in order, with checklists |
| `07_DEPLOYMENT.md` | Environments, CI/CD, infra-as-code, runbooks, on-call |
| `08_GO_TO_MARKET.md` | Pre-launch waitlist, launch playbook, growth loops, partnerships |
| `09_AI_PROMPTS.md` | Versioned LLM prompts for extraction, ranking, summarization |
| `10_LEGAL_COMPLIANCE.md` | DPDP Act, Instagram/YouTube ToS, affiliate disclosure, terms |

## How to use this with Claude Code

1. Open the project folder in Claude Code.
2. Claude Code reads `CLAUDE.md` automatically — that's the entry point.
3. To start building: ask Claude Code to "begin Phase 1". It will read `docs/06_PHASES.md`, scaffold the monorepo, and stop at the manual test checklist.
4. Work phase by phase. Don't skip ahead. Each phase produces a deployable artifact.
5. When stuck on a product question, ask the human (you). When stuck on a tech question, the architecture doc is the source of truth.

## North-star metric

**Itineraries generated per week.** Everything we build either grows this number or improves the conversion of an itinerary into a booking. Anything that doesn't ladder up gets cut.

## What's explicitly out of scope at launch

- Flight booking (we link out, no inventory partnership v1)
- Restaurant reservations (we recommend, we don't book — MVP)
- Train/bus booking (link out)
- Multi-language UI (English only at launch — Hindi v2)
- Web-first experience (mobile is primary; web is read-only viewer + admin until v2)
- Group payments (Voyago Pro feature, post-launch)
- Offline mode (post-launch)
- Custom map tiles (use Mapbox + Google Places)

## Names you'll see

- **Reel** — any short-form travel video (Instagram, YouTube Shorts, TikTok later).
- **Place candidate** — a possible location extracted by the AI, before enrichment.
- **Place** — an enriched, geo-resolved location with metadata.
- **Trip item** — a single thing on a day (a place, a meal, a stay, a transit segment).
- **Vibe** — the user's preference profile for a trip (nature, adventure, leisure, food, nightlife, monuments).
- **Pace** — relaxed / balanced / packed; controls how many items per day.
- **Stay** — accommodation. Always has an affiliate link if booked through us.

## Founder priorities, in order

1. **Ship the wedge** (paste reel → get itinerary) within 12 weeks of starting. Everything else follows.
2. **Stay below ₹50k/mo infra spend** until 5,000 weekly active itineraries.
3. **Don't over-engineer** the things that don't matter yet (k8s, custom CRDT, distributed tracing) — they're scaffolded so we can flip them on, not built day one.
4. **Affiliate revenue from day one of public launch** — Phase 10 is non-negotiable for MVP.
5. **Treat Instagram/YouTube ToS as hard constraints**, not suggestions. See `docs/10_LEGAL_COMPLIANCE.md`.

## How to run locally

### Prerequisites

- Node.js 20+
- pnpm 9+ (`curl -fsSL https://get.pnpm.io/install.sh | sh -`)
- Python 3.12+ (for AI worker)
- Docker (for Postgres + Redis)

### 1. Start infrastructure

```bash
docker compose -f infrastructure/docker/docker-compose.dev.yml up -d
```

### 2. Install dependencies

```bash
pnpm install
```

### 3. Set up environment

```bash
cp .env.example .env
# Edit .env if your Postgres/Redis ports differ from defaults
```

### 4. Build shared packages + start all services

```bash
pnpm turbo build        # compile packages once
pnpm turbo dev          # starts api (:4000), web (:3000), mobile (expo)
```

The AI worker runs separately:

```bash
cd apps/ai-worker
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --port 5050 --reload
```

### 5. Verify

```bash
curl http://localhost:4000/health   # → {"status":"ok","version":"0.0.0","checks":{}}
curl http://localhost:5050/health   # → {"status":"ok","version":"0.1.0"}
open http://localhost:3000          # marketing placeholder
```

### Run tests

```bash
pnpm turbo test                     # all TS packages
cd apps/ai-worker && pytest         # Python worker
```
