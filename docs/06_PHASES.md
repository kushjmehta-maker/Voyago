# 06 — Voyago Build Phases

> The 13-phase build plan, in order. Each phase produces a deployable artifact. Do not skip phases. Do not move on until the manual test checklist passes locally.

## How to read this

Each phase has:
- **Goal** — what is true at the end.
- **Deliverables** — concrete outputs.
- **File tree** — what gets created/modified.
- **Migrations** — DB changes.
- **Key code** — critical scaffolding.
- **Env additions** — new env vars.
- **Run instructions** — how to start it locally.
- **Manual test checklist** — every box must be ticked before merging.
- **Definition of done.**

## Pre-phase setup (Day 0, ~2 hours)

Before Phase 1:

- [ ] Buy domain `voyago.app` (Namecheap or similar). Backup: `getvoyago.com`.
- [ ] Create GitHub repo `voyago` (private).
- [ ] Create Supabase project, region `ap-south-1` (Mumbai).
- [ ] Create Upstash Redis instance, region nearest to Mumbai.
- [ ] Create Vercel team account.
- [ ] Create Railway account.
- [ ] Apply for Anthropic startup credits (claude.com/anthropic-startups).
- [ ] Apply for Google Cloud startup credits.
- [ ] Razorpay test account.
- [ ] Resend account.
- [ ] Sentry account, three projects (api, mobile, web).
- [ ] Posthog cloud account.
- [ ] BetterStack account (uptime + logs).
- [ ] Set up password manager entries for all of the above.
- [ ] Apple Developer membership ($99). Google Play Developer ($25).

---

## Phase 1 — Monorepo Foundation

**Goal**: `pnpm dev` starts API + web + mobile + AI worker locally. CI green on a fresh PR.

### Deliverables
- pnpm + Turborepo monorepo scaffolded.
- `apps/api` Fastify app with `/health` + structured logging.
- `apps/web` Next.js 15 with marketing landing page placeholder.
- `apps/mobile` Expo with single screen.
- `apps/ai-worker` Python FastAPI with `/health`.
- Shared packages: `shared-types`, `db`, `config`, `logger`, `queue`.
- ESLint + Prettier + Husky pre-commit + Conventional Commits enforcement.
- GitHub Actions: lint, typecheck, test, build pipeline.
- `docker-compose.dev.yml` for local Postgres + Redis.

### File tree (what gets created)
```
voyago/
  pnpm-workspace.yaml
  turbo.json
  package.json
  tsconfig.base.json
  .github/workflows/ci.yml
  .husky/pre-commit
  .editorconfig
  .gitignore
  apps/
    api/
      package.json
      tsconfig.json
      src/
        server.ts                 # Fastify boot
        plugins/
          logger.plugin.ts
          health.plugin.ts
          error-handler.plugin.ts
          correlation-id.plugin.ts
          rate-limit.plugin.ts
        env.ts                    # zod-validated env loader
      __tests__/health.test.ts
    web/
      package.json
      next.config.mjs
      app/
        layout.tsx
        page.tsx                  # landing
        globals.css
      tailwind.config.ts
    mobile/
      package.json
      app.config.ts
      App.tsx
      app/
        index.tsx                 # placeholder home
    ai-worker/
      pyproject.toml
      app/
        __init__.py
        main.py                   # FastAPI + /health
      tests/test_health.py
      Dockerfile
  packages/
    shared-types/
      package.json
      src/
        index.ts
        contracts/
          common.ts                # Cursor, Pagination, ApiError
        errors/
          app-error.ts
    db/
      package.json
      src/
        client.ts
        schema/index.ts
      drizzle.config.ts
    config/
      src/
        env-schema.ts
        feature-flags.ts
    logger/
      src/index.ts                  # pino + correlation
    queue/
      src/index.ts                  # BullMQ wrapper stub
    test-utils/
      src/index.ts
  infrastructure/
    docker/
      docker-compose.dev.yml
    k8s/                              # placeholder, README only
  docs/                              # already exists
```

### Migrations
None yet (Phase 2 starts migrations).

### Key code

`apps/api/src/server.ts`:
```ts
import Fastify from 'fastify'
import { env } from './env.js'
import { loggerPlugin } from './plugins/logger.plugin.js'
import { errorHandlerPlugin } from './plugins/error-handler.plugin.js'
import { correlationIdPlugin } from './plugins/correlation-id.plugin.js'
import { healthPlugin } from './plugins/health.plugin.js'
import { rateLimitPlugin } from './plugins/rate-limit.plugin.js'

export async function buildApp() {
  const app = Fastify({ logger: false, disableRequestLogging: true })
  await app.register(correlationIdPlugin)
  await app.register(loggerPlugin)
  await app.register(errorHandlerPlugin)
  await app.register(rateLimitPlugin)
  await app.register(healthPlugin)
  return app
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const app = await buildApp()
  await app.listen({ port: env.PORT, host: '0.0.0.0' })
  app.log.info({ port: env.PORT }, 'voyago api up')
}
```

`apps/api/src/env.ts`:
```ts
import { z } from 'zod'
import 'dotenv/config'

const Schema = z.object({
  NODE_ENV: z.enum(['development','staging','production']).default('development'),
  PORT: z.coerce.number().default(4000),
  LOG_LEVEL: z.enum(['fatal','error','warn','info','debug','trace']).default('info'),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  CORRELATION_HEADER: z.string().default('x-correlation-id'),
})
export const env = Schema.parse(process.env)
export type Env = z.infer<typeof Schema>
```

`packages/logger/src/index.ts`:
```ts
import pino from 'pino'
const redact = ['*.password','*.refreshToken','*.accessToken','*.code','*.codeHash','req.headers.authorization']
export function createLogger(opts: { level: string }) {
  return pino({
    level: opts.level,
    redact,
    base: undefined,
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: { level: (label) => ({ level: label }) }
  })
}
```

`turbo.json`:
```json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "dev": { "cache": false, "persistent": true },
    "build": { "dependsOn": ["^build"], "outputs": ["dist/**",".next/**"] },
    "lint": {},
    "typecheck": { "dependsOn": ["^build"] },
    "test": { "dependsOn": ["^build"] }
  }
}
```

`.github/workflows/ci.yml`:
```yaml
name: ci
on: [push, pull_request]
jobs:
  build:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:16
        ports: ['5432:5432']
        env: { POSTGRES_PASSWORD: postgres }
        options: >-
          --health-cmd pg_isready --health-interval 5s --health-timeout 5s --health-retries 5
      redis:
        image: redis:7
        ports: ['6379:6379']
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v3
        with: { version: 9 }
      - uses: actions/setup-node@v4
        with: { node-version: 20, cache: 'pnpm' }
      - run: pnpm install --frozen-lockfile
      - run: pnpm turbo lint typecheck test build
      - uses: actions/setup-python@v5
        with: { python-version: '3.12' }
      - run: pip install -r apps/ai-worker/requirements.txt
      - run: pytest apps/ai-worker
```

### Env additions (`.env.example`)
```
NODE_ENV=development
PORT=4000
LOG_LEVEL=info
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/voyago
REDIS_URL=redis://localhost:6379
CORRELATION_HEADER=x-correlation-id

# Mobile/Expo (separate env)
EXPO_PUBLIC_API_BASE_URL=http://localhost:4000

# Web (Next)
NEXT_PUBLIC_API_BASE_URL=http://localhost:4000
```

### Run instructions
```
docker compose -f infrastructure/docker/docker-compose.dev.yml up -d
pnpm install
pnpm turbo build
pnpm turbo dev
```

### Manual test checklist
- [ ] `curl http://localhost:4000/health` returns 200 with version + checks.
- [ ] Browse `http://localhost:3000/` → marketing placeholder loads.
- [ ] `pnpm --filter mobile start` opens Expo dev server.
- [ ] Open Expo Go on phone → mobile placeholder screen renders.
- [ ] `curl http://localhost:5050/health` (AI worker) returns 200.
- [ ] `pnpm test` passes (1+ test in api, 1+ in ai-worker).
- [ ] Pre-commit hook runs ESLint and rejects a `console.log`.
- [ ] PR opened on GitHub → CI runs and turns green.

### Definition of done
- All checklist boxes ticked.
- README.md at repo root updated with "How to run locally".
- Tag `v0.1.0`.

---

## Phase 2 — Auth & Users

**Goal**: A user can sign up via OTP (phone or email), receive JWTs, refresh, and read `/v1/me` from mobile, web, and curl.

### Deliverables
- `services/auth/` with module surface.
- OTP issuer (Twilio for phone, Resend for email).
- JWT signing + verifying with rotation.
- `/v1/auth/otp/request`, `/v1/auth/otp/verify`, `/v1/auth/refresh`, `/v1/auth/logout`, `/v1/me`, `/v1/me/sessions`.
- Mobile: S2 (Auth) screen + S3 (Vibe quiz).
- Web: minimal auth flow (admin only at this stage).

### Migrations
- `0001_extensions.sql`
- `0002_auth.sql` (users, user_profiles, otp_attempts, user_sessions)
- `0003_idempotency.sql`

### Key code

`services/auth/src/otp.ts`:
```ts
export async function requestOtp(input: { channel: 'phone'|'email', destination: string }) {
  await assertNotRateLimited(input.destination)
  const code = randomDigits(6)
  const codeHash = await bcryptHash(code)
  const otp = await db.insert(otpAttempts).values({
    channel: input.channel,
    destination: input.destination,
    codeHash,
    expiresAt: new Date(Date.now() + (input.channel === 'phone' ? 5 : 10) * 60_000),
  }).returning().get()
  if (input.channel === 'phone') await sendSms(input.destination, smsTemplate(code))
  else await sendEmail(input.destination, emailTemplate(code))
  return { id: otp.id, expiresAt: otp.expiresAt, attemptsLeft: 3 }
}
```

`services/auth/src/jwt.ts`: HS256 sign + verify, payload `{ sub, plan, sid }`.

`services/auth/src/plan-gates.ts`:
```ts
export async function assertCanCreateTrip(userId: string) {
  const user = await getUser(userId)
  const cap = configGet('free.maxTripsLifetime', 3)
  if (user.plan === 'free' && user.tripsLifetimeCount >= cap) {
    throw new AppError('plan.limit.trips', 403, 'Free plan limit reached.')
  }
}
```

### Env additions
```
JWT_SECRET=...                    # 64+ chars, generated
JWT_ACCESS_TTL_SECONDS=900
JWT_REFRESH_TTL_SECONDS=2592000

TWILIO_ACCOUNT_SID=...
TWILIO_AUTH_TOKEN=...
TWILIO_FROM_PHONE=+1...

RESEND_API_KEY=...
RESEND_FROM_EMAIL=hello@voyago.app

OTP_RATE_LIMIT_PER_HOUR=5
OTP_TEST_BYPASS_DESTINATIONS=     # comma-list of test phones/emails that get '000000'
```

### Manual test checklist
- [ ] `POST /v1/auth/otp/request` with `+91...` returns 200 + expiry.
- [ ] Real Twilio SMS arrives (test number with whitelisted destination — can also use bypass).
- [ ] `POST /v1/auth/otp/verify` with code → returns user + tokens.
- [ ] `GET /v1/me` with Bearer token → returns user with `plan: 'free'`.
- [ ] Refresh token flow works; old refresh becomes invalid.
- [ ] Bad code 3 times in a row → returns `auth.otp.locked`.
- [ ] Mobile S2 → S3 → S4 (empty trips list) flow runs end-to-end on iOS sim.
- [ ] RLS test: SELECT users from a different `auth.uid()` returns no rows.
- [ ] Sessions list shows current device.

### Definition of done
All boxes; auth integrated into Fastify request lifecycle; tag `v0.2.0`.

---

## Phase 3 — Trip Core Domain

**Goal**: User can manually create a trip, add days, add custom items, edit, delete. State machine enforced. Free-tier cap enforced.

### Deliverables
- `services/trip/` module.
- `/v1/trips`, `/v1/trips/:id`, `/v1/trips/:id/items`, `/v1/trips/:id/items/:id` endpoints.
- Trip state machine in `services/trip/state-machine.ts`.
- Mobile: S4 (trips list), S5 (trip detail without reels — manual-only mode).

### Migrations
- `0004_personalization.sql`
- `0005_trips_core.sql`

### Key code

`services/trip/src/state-machine.ts`:
```ts
const transitions: Record<TripState, TripState[]> = {
  draft:       ['processing','archived','failed'],
  processing:  ['ready','failed'],
  ready:       ['editing','optimizing','locked','archived'],
  editing:     ['ready'],
  optimizing:  ['ready'],
  locked:      ['archived'],
  archived:    [],
  failed:      ['draft','archived'],
}
export function canTransition(from: TripState, to: TripState) {
  return transitions[from].includes(to)
}
```

`services/trip/src/index.ts`:
```ts
export interface TripModule {
  createTrip(userId: string, input: TripCreateInput): Promise<TripDTO>
  getTrip(userId: string, id: string): Promise<TripDTO>
  listTrips(userId: string, q: { cursor?: string, limit?: number, state?: TripState }): Promise<Page<TripDTO>>
  patchTrip(userId: string, id: string, patch: Partial<TripDTO>): Promise<TripDTO>
  archive(userId: string, id: string): Promise<void>
  advanceState(id: string, to: TripState, ctx?: object): Promise<TripDTO>
  addItem(userId: string, tripId: string, dayId: string, input: TripItemInput): Promise<TripItemDTO>
  // ...
}
```

### Manual test checklist
- [ ] Create trip → 201 with `state=draft`.
- [ ] Free user creates 3 trips, 4th attempt → 403 `plan.limit.trips`.
- [ ] List trips → returns ordered by recently active.
- [ ] Add day, add 3 items, reorder, delete, all visible.
- [ ] Patch dates → trip_days.date materialized correctly.
- [ ] Illegal state transition (`archived → ready`) returns 409 `trip.illegal_state`.
- [ ] Mobile S4 + S5 happy path works on iOS + Android sim.
- [ ] RLS: another user trying to read your trip returns 404 (not 403).

### Definition of done
Tag `v0.3.0`.

---

## Phase 4 — Media Ingestion Pipeline

**Goal**: Pasting a reel URL into a trip queues a job, fetches metadata (oEmbed for IG, YouTube Data API or yt-dlp for YT), stores `media_assets` row.

### Deliverables
- `services/media/` module.
- `/v1/trips/:tripId/media`, `/v1/trips/:tripId/media/bulk`, retry endpoint.
- BullMQ `media-ingest` queue + worker.
- Mobile S7 (Add reel sheet).
- IG oEmbed integration via Facebook Graph API or fallback parser.
- YouTube metadata via YouTube Data API v3.

### Migrations
- `0006_media.sql`

### Key code

`services/media/src/url-parser.ts`:
```ts
const IG_PATTERNS = [
  /^https:\/\/(www\.)?instagram\.com\/(reel|p)\/([A-Za-z0-9_-]+)/,
  /^https:\/\/(www\.)?instagram\.com\/share\/([A-Za-z0-9_-]+)/, // mobile share fallback
]
const YT_PATTERNS = [
  /^https:\/\/(www\.)?youtube\.com\/shorts\/([A-Za-z0-9_-]+)/,
  /^https:\/\/(www\.)?youtube\.com\/watch\?v=([A-Za-z0-9_-]+)/,
  /^https:\/\/youtu\.be\/([A-Za-z0-9_-]+)/,
]
export function parseUrl(url: string): { source: 'instagram'|'youtube', id: string } | null { ... }
```

`services/media/src/ingest-worker.ts`:
```ts
queue.process('media-ingest', async (job) => {
  const { mediaId } = job.data
  const m = await getMedia(mediaId)
  try {
    const meta = m.source === 'instagram' ? await fetchInstagramMeta(m.sourceUrl) : await fetchYouTubeMeta(m.sourceId)
    await updateMedia(mediaId, { ...meta, status: 'fetched' })
    await aiQueue.add('extract', { mediaId }, jobOpts(mediaId))
  } catch (e) {
    await updateMedia(mediaId, { status: 'failed', failureReason: serialize(e), retryCount: m.retryCount + 1 })
    throw e
  }
})
```

### Env additions
```
META_GRAPH_API_TOKEN=                   # for IG oEmbed (Pro tier)
META_APP_ID=
META_APP_SECRET=
YOUTUBE_API_KEY=
YT_DLP_BIN=/usr/local/bin/yt-dlp        # only used in worker, not API
```

### Manual test checklist
- [ ] Paste a public IG reel URL → media row created `status=pending`.
- [ ] Within ~5s status flips to `fetched`, thumbnail URL filled.
- [ ] Paste a YouTube Shorts URL → same flow.
- [ ] Paste 25 URLs in bulk → all queued, no race conditions.
- [ ] Paste private IG → status=failed with `media.url.inaccessible`.
- [ ] Paste a non-IG, non-YT URL → 400 `media.url.unsupported`.
- [ ] Free user: 16th reel in same trip → 403 `plan.limit.reels`.
- [ ] Idempotency: same URL twice in same trip → second returns the existing record (409 `media.dup_in_trip`).

### Definition of done
Tag `v0.4.0`.

---

## Phase 5 — AI Extraction Service

**Goal**: For each `media_assets` row, run the Python AI worker to extract place candidates with confidence scores. Store `ai_extractions`.

### Deliverables
- `apps/ai-worker/`: Python FastAPI + Celery worker.
- Frame sampler (ffmpeg-python) for YouTube videos.
- OCR (EasyOCR) on sampled frames.
- Caption parser.
- Vision-based landmark hint via Claude Sonnet 4.6 (see `09_AI_PROMPTS.md`).
- Candidate generator + confidence scoring.
- TS orchestrator in `services/ai-extraction/`.
- `ai-extraction` BullMQ queue.
- Cost logging per extraction.

### Migrations
- `0007_ai_extractions.sql`

### Key code

`apps/ai-worker/app/main.py`:
```python
from fastapi import FastAPI
from .extraction import run_extraction
app = FastAPI()

@app.get("/health")
def health(): return {"status":"ok"}

@app.post("/extract")
async def extract(req: ExtractReq):
    return await run_extraction(req)
```

`apps/ai-worker/app/extraction.py`:
```python
async def run_extraction(req: ExtractReq) -> ExtractResp:
    # 1. download (yt-dlp for YT short ; for IG, use the public oEmbed thumbnail and caption only)
    media = await acquire_media(req)

    # 2. for video: sample 5-12 frames at uniform intervals
    frames = sample_frames(media) if media.has_video else []

    # 3. OCR each frame; concat unique strings
    ocr_text = run_ocr(frames)

    # 4. compose context: caption + ocr_text + author_username
    context = build_context(media, ocr_text)

    # 5. ask Claude (Sonnet 4.6) — see 09_AI_PROMPTS.md `extractor.v3`
    candidates = await claude_extract(context, frames[:3])

    # 6. confidence scoring: combine LLM-stated confidence + heuristic checks
    scored = score_candidates(candidates, ocr_text, media.caption)

    return ExtractResp(candidates=scored, vibe_signals=infer_vibes(context),
                       cost_usd=meter.spent, duration_ms=...)
```

`services/ai-extraction/src/orchestrator.ts`:
```ts
queue.process('ai-extraction', async (job) => {
  const { mediaId } = job.data
  const media = await mediaModule.getById(mediaId)
  const inputHash = sha256({ url: media.sourceUrl, captionLen: media.caption?.length ?? 0 })
  // cache hit?
  const cached = await db.query.aiExtractions.findFirst({ where: eq(extractions.inputHash, inputHash) })
  if (cached?.status === 'succeeded') return reuse(cached, mediaId)

  const start = Date.now()
  await markRunning(mediaId)
  const resp = await aiWorkerClient.extract({ media })
  await db.insert(extractions).values({
    mediaId, status: resp.candidates.length ? 'succeeded' : 'partial',
    modelVersion: resp.modelVersion, attempt: 1, inputHash,
    candidates: resp.candidates, textEvidence: resp.textEvidence, vibeSignals: resp.vibeSignals,
    costUsd: resp.costUsd, durationMs: Date.now() - start,
  })
  await mediaModule.markEnriched(mediaId)
  for (const c of resp.candidates) await placeQueue.add('enrich', { mediaId, candidate: c })
})
```

### Env additions
```
ANTHROPIC_API_KEY=
ANTHROPIC_MODEL_EXTRACTOR=claude-sonnet-4-6
ANTHROPIC_MODEL_RANKER=claude-haiku-4-5-20251001
AI_WORKER_URL=http://localhost:5050
AI_WORKER_TOKEN=...                   # mTLS in prod; bearer at MVP
AI_FRAMES_PER_VIDEO=8
AI_MAX_COST_USD_PER_EXTRACTION=0.20
```

### Manual test checklist
- [ ] Paste an IG reel about Coorg → after ~30-60s, `ai_extractions` row has 5+ candidates with confidence.
- [ ] Same URL re-pasted in another trip → cache hit, second extraction reuses, no LLM call.
- [ ] Frame-less IG (caption-only) still produces candidates from caption.
- [ ] Vague reel ("vibes only") → 0 candidates, status=partial, no crash.
- [ ] Cost log shows per-extraction USD value within budget cap.
- [ ] DLQ: simulate Anthropic 5xx → job retries with backoff, eventually goes to DLQ.

### Definition of done
Tag `v0.5.0`. P95 extraction time < 90s on Railway production-like instance.

---

## Phase 6 — Place Enrichment

**Goal**: Each candidate from extraction resolves to a `places` row with geocode, hours, photos, categories. Duplicates collapse.

### Deliverables
- `services/place-enrichment/` module.
- Google Places API integration (Text Search → Place Details).
- OSM fallback when Google has no result.
- Dedup logic: match on (geo within 50m AND name fuzzy match) OR `google_place_id`.
- `place-enrichment` queue + worker.
- Photo fetch (Google Place Photos), stored as URLs (we don't host).
- Category inference using `place_categories` taxonomy.

### Migrations
- `0008_places.sql`

### Key code

`services/place-enrichment/src/enrich.ts`:
```ts
export async function enrich(candidate: Candidate, mediaCity?: string): Promise<Place> {
  // 1. Try Google Places Text Search with bias (city + candidate.name)
  const g = await google.findPlace(candidate.name, candidate.lat, candidate.lng, mediaCity)

  if (g) {
    const existing = await findByGooglePlaceId(g.placeId)
    if (existing) return updatePlace(existing.id, mergeFromGoogle(g))
    return createPlaceFromGoogle(g)
  }

  // 2. OSM fallback
  const o = await osm.search(candidate.name, candidate.lat, candidate.lng)
  if (o) {
    const existing = await findByOsmId(o.osmId)
    if (existing) return updatePlace(existing.id, mergeFromOSM(o))
    return createPlaceFromOSM(o)
  }

  // 3. last resort: insert as unverified, requires manual review
  return createUnverifiedPlace(candidate)
}
```

### Env additions
```
GOOGLE_PLACES_API_KEY=
GOOGLE_PLACES_DAILY_BUDGET_USD=10
OSM_NOMINATIM_URL=https://nominatim.openstreetmap.org
OSM_USER_AGENT=voyago-prod (ops@voyago.app)
```

### Manual test checklist
- [ ] After extraction, `places` rows are created and linked via `place_aliases`.
- [ ] "Anjuna Beach" candidate dedupes against existing record on second extraction.
- [ ] Place row has lat/lng, primary_category, hours, 1+ image.
- [ ] Google budget guard: simulate quota → falls back to OSM gracefully.
- [ ] Trigram search `?q=anjuna` returns the place.

### Definition of done
Tag `v0.6.0`.

---

## Phase 7 — Personalization Engine

**Goal**: User vibe profile influences ranking. Place + reel-frequency + popularity + distance scored into a single score, used downstream.

### Deliverables
- `services/personalization/` module.
- Score function with config-driven weights.
- Signal recording on every UI action (saved, removed, click, book).
- Vibe inference from extractions over time.

### Migrations
- `0009_user_signals.sql`

### Key code

`services/personalization/src/score.ts`:
```ts
export function scorePlace(input: ScoreInput): { score: number, breakdown: Breakdown } {
  const w = configGet('personalization.weights', defaultWeights)
  const aff = userAffinity(input.user, input.place)
  const freq = clamp01(input.reelMentions / 5)
  const pop  = input.place.popularity
  const dist = distancePenalty(input.place.geo, input.cluster.centroid)
  const fresh = freshnessBoost(input.place.createdAt)
  const score = w.affinity*aff + w.reelFreq*freq + w.popularity*pop - w.distancePenalty*dist + w.freshness*fresh
  return { score, breakdown: { aff, freq, pop, dist, fresh } }
}
```

### Manual test checklist
- [ ] User picks "nature" vibe → nature places score higher in test fixture.
- [ ] Distance penalty: a place 50km out of cluster centroid scores lower.
- [ ] Re-rank determinism: same inputs → same score.
- [ ] Recording 5 `book_completed` signals on same place lifts that place's affinity for next trip.

### Definition of done
Tag `v0.7.0`.

---

## Phase 8 — Itinerary Generation Engine — **MVP shipping point**

**Goal**: User pastes reels, taps Generate, sees a day-by-day plan within ~90s. This is the first end-to-end demo-able product.

### Deliverables
- `services/itinerary-engine/` module.
- Cluster algorithm (DBSCAN-lite via `density-clustering` lib).
- Day allocator with constraints.
- Item synthesizer (places + meals + structural slots).
- Naive routing (we'll improve in Phase 9).
- `trip-itinerary-rebuild` queue + worker.
- Realtime progress events emitted (via Supabase Realtime).
- Mobile S5 full processing/ready states.
- **Public soft launch** to friends/family + waitlist (see `08_GO_TO_MARKET.md`).

### Key code

`services/itinerary-engine/src/build.ts`:
```ts
export async function buildForTrip(tripId: string): Promise<TripPlan> {
  const trip = await tripModule.getTrip(SYSTEM, tripId)
  const profile = await personalization.getProfile(trip.ownerId)
  const places = await getEnrichedPlacesForTrip(tripId)
  if (places.length === 0) throw new AppError('extraction.failed', 422)

  const clusters = cluster(places, { eps: 5_000 /* meters */, minPts: 1 })
  const days = allocateDays(clusters, daysBetween(trip.startDate, trip.endDate))

  const items: TripItemInput[] = []
  for (const day of days) {
    const dayItems = greedyFill({
      candidates: day.cluster.places,
      target: paceToCount(trip.pace),
      profile, trip,
    })
    const withMeals = injectMealSlots(dayItems)
    const ordered = await routing.optimizeDay(withMeals, defaultMode(trip))
    items.push(...ordered.map((i, idx) => toTripItemInput({ ...i, dayIndex: day.index, position: idx*100 })))
  }

  await tripModule.replaceItems(tripId, items)
  await tripModule.advanceState(tripId, 'ready')
  return { totalItems: items.length }
}
```

### Manual test checklist
- [ ] Paste 6 reels covering Goa → tap Generate → trip moves Draft → Processing → Ready in <90s.
- [ ] Day count matches dates; if dates not set, generate over 3 days default.
- [ ] Items have realistic time windows (no 3am cafés).
- [ ] Multi-city test: 5 reels Goa + 3 reels Hampi → 2 clusters → days split.
- [ ] Pace=relaxed → ~3 items/day. Packed → ~6.
- [ ] Realtime progress: mobile sees "Found 12 places · Building routes…".
- [ ] Generate again with rebuild=true → wipes and rebuilds.
- [ ] Failure path (0 candidates) → state=failed, friendly mobile UI.

### Definition of done
Tag `v0.8.0`. This is **MVP**. Open soft beta. Start measuring conversion funnel.

---

## Phase 9 — Routing Engine

**Goal**: Replace naive routing with proper time-window-aware optimization. Travel chips between items show real durations.

### Deliverables
- `services/routing/` module.
- Distance matrix builder (Mapbox Matrix API + `routing_cache`).
- Greedy seed (nearest neighbor with vibe affinity tie-break).
- 2-opt swap optimization, time-window constrained.
- Travel mode picker: scooter (India default) / drive / walk.
- `/v1/trips/:id/optimize` endpoint (paid feature).

### Migrations
- `0010_routing_cache.sql`

### Key code

`services/routing/src/optimize.ts` — pseudo:
```ts
export async function optimizeDay(items: Item[], mode: Mode): Promise<Item[]> {
  const matrix = await distanceMatrix(items.map(i => i.geo), mode)
  let order = nearestNeighborSeed(items, matrix)
  order = twoOpt(order, matrix, { maxIterations: 200, respectTimeWindows: true })
  return assignTimes(order, matrix, mode)
}
```

### Env additions
```
MAPBOX_ACCESS_TOKEN=
ROUTING_DAILY_BUDGET_USD=8
ROUTING_DEFAULT_MODE=scooter
```

### Manual test checklist
- [ ] 6 places same city → travel time chips show realistic minutes (15-30 mins typical).
- [ ] Timeline doesn't double-book; opening hours respected.
- [ ] Free user calls /optimize → 403 `plan.feature_locked`.
- [ ] Cache hit on 2nd identical day → no Mapbox call (verified in logs).

### Definition of done
Tag `v0.9.0`.

---

## Phase 10 — Stay Recommendation — **Revenue starts**

**Goal**: For every Ready trip, surface 5+ stays with affiliate links. User can click and book; click events recorded.

### Deliverables
- `services/stay/` module.
- Booking.com + MakeMyTrip + Agoda affiliate API integration.
- Stay candidate fetcher (per cluster centroid + budget tier).
- Ranking (distance to items + rating + price match + vibe).
- Affiliate URL builder.
- `/v1/trips/:id/stays`, `/v1/trips/:id/stays/:id/click` endpoints.
- Mobile S8 + S9 screens.
- **First affiliate revenue** if any user books.

### Migrations
- `0011_stays.sql`

### Manual test checklist
- [ ] Goa trip → 20 stays returned (paid) or 5 (free).
- [ ] Top result is geographically near trip items (centroid distance <8km).
- [ ] Click → 200 with redirectUrl, opens partner page with affiliate tag in URL.
- [ ] `affiliate_events` row of type `click` written.
- [ ] Each partner's tag visible in URL ("aid=" or "affid=" etc.).

### Definition of done
Tag `v1.0.0` — **first public release.** Apple App Store + Google Play submissions begin.

---

## Phase 11 — Real-Time Collaboration

**Goal**: Two users on the same trip see each other's edits live (presence + item changes + comments).

### Deliverables
- `services/collaboration/` module.
- Supabase Realtime channel auth.
- Presence broadcasts.
- yjs CRDT in mobile editor for item ordering within day.
- Server-side validation before broadcasting changes.
- Comments thread per item.
- Invite flow (S2 collab invite).

### Migrations
- `0012_collaboration.sql`

### Manual test checklist
- [ ] User A invites user B by email → B receives invite + push.
- [ ] Both open same trip on different devices → presence avatars visible.
- [ ] A reorders Day 2 items → B sees change within 2s.
- [ ] B adds an item → A sees toast "B added X to Day 3".
- [ ] Both edit same item title at same time → last-write-wins by timestamp; surfaces conflict toast.
- [ ] Free user tries collab → paywall.
- [ ] Comments on an item appear for both users; resolve toggles for both.

### Definition of done
Tag `v1.1.0`.

---

## Phase 12 — Booking & Affiliate Tracking

**Goal**: End-to-end revenue attribution: impression → click → conversion → ledger reconciliation.

### Deliverables
- `services/booking/` module.
- Webhook receivers: Booking.com (or pixel-based for Booking, since their webhook for SAN is conversion file based — we'll cover that), MMT, Agoda, GYG.
- Conversion attribution within partner's window.
- Revenue ledger: monthly close + variance vs partner reports.
- Admin dashboard: GMV by partner, take rate, top-converting trips.
- Attribution recording for impressions and clicks (record_impression endpoint hit on stay card view).
- Fraud heuristics: same IP + many clicks short window → flag.

### Migrations
- `0013_booking.sql`

### Manual test checklist
- [ ] Stay impression event recorded when user scrolls past stay card.
- [ ] Click → recorded with tracking_id; redirectUrl unique per user/trip.
- [ ] Webhook from partner → conversion event recorded with INR-normalized amount.
- [ ] Admin /affiliate/ledger?month=2026-05 → shows computed totals per partner.
- [ ] Variance entry created when reported differs from computed.

### Definition of done
Tag `v1.2.0`.

---

## Phase 13 — Observability & Hardening

**Goal**: Production-grade ops. Logs, traces, metrics, DLQs, circuit breakers, rate limits, on-call.

### Deliverables
- Sentry on api, mobile, web; source maps uploading via CI.
- OpenTelemetry tracing in api + ai-worker; exported to Honeycomb.
- Prometheus `/metrics` for api; scraped to Grafana Cloud.
- BullMQ DLQ alerts via BetterStack.
- Circuit breakers (`opossum`) on external calls (Anthropic, Google Places, Mapbox, partner APIs).
- Backpressure: queue concurrency limits enforced; rate-limit replies on `429`.
- Per-user rate limit tuned per route.
- Runbook in `07_DEPLOYMENT.md`.
- Load test scripts (`k6`) for: trip generation flow, stay query, auth.
- Disaster recovery test (restore from yesterday's backup).

### Manual test checklist
- [ ] Error in extraction worker → Sentry issue with breadcrumb chain.
- [ ] Trace from mobile → api → ai-worker visible in Honeycomb.
- [ ] Push 200 simultaneous trip generations → no crashes; queue backs up cleanly.
- [ ] Anthropic key invalidated → circuit breaker opens; user gets graceful error not 500.
- [ ] DLQ depth 11 → BetterStack alert fires.
- [ ] DPDP delete-account flow tested end to end.
- [ ] Backup restore on staging completes < 30 minutes.

### Definition of done
Tag `v1.3.0`. Production SLO targets:
- API availability 99.5%/month
- p95 trip detail < 800ms
- p95 trip generation < 90s
- Push delivery within 10s of event

---

## Post-Phase 13 — what comes next

These are V1.5 / V2 candidates, prioritized by impact:

1. **Hindi localization.**
2. **Voyago Pro tier**: group cost split, expense tracking, RSVP.
3. **Creator program**: white-label landing pages with rev-share.
4. **Discover tab**: curated reel collections.
5. **Offline mode** (cache trip detail + last viewed map tiles).
6. **iPad / web app polish.**
7. **Apple Maps + Google Maps app deep-links** for navigation.
8. **Calendar integration** (push trip days as events).
9. **Trip post-mortem journal** (photo upload, what was great).
10. **Recommendations from history** ("you'd love Coorg" based on past Goa trips).

## Phase summary table

| # | Phase | Owns | Unlocks |
|---|---|---|---|
| 1 | Monorepo Foundation | dev environment | Everything else |
| 2 | Auth & Users | identity, sessions, plan | Personalization, all user-scoped APIs |
| 3 | Trip Core | trips, days, items | Manual trip creation |
| 4 | Media Ingestion | media_assets | Reel paste flow |
| 5 | AI Extraction | ai_extractions | Place candidates |
| 6 | Place Enrichment | places | Real, mappable places |
| 7 | Personalization | profiles, signals | Smart ranking |
| 8 | Itinerary Generation | trip_items synthesis | **MVP shippable** |
| 9 | Routing | optimized routes | Smart routing (paid) |
| 10 | Stays | stays, offers, rankings | **Revenue starts** |
| 11 | Collaboration | sessions, comments | Multi-user trips |
| 12 | Booking | affiliate_events, ledger | Attributed revenue |
| 13 | Observability | logs, traces, metrics | Prod-grade ops |
