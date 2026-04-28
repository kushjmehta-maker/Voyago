# 03 — Voyago Architecture

> **Modular monolith with microservice-shaped boundaries.** One deployable, 13 internal modules. Designed to be cracked open as load grows.

## Core principle

The original brief mandates microservices. The reality of a solo founder + Claude Code is that operating 13 deploys, 13 CI pipelines, 13 secrets buckets, and 13 on-call rotations on day 1 will kill velocity and burn cash.

We resolve this with a discipline: **the code is shaped like microservices, but it deploys as one unit.** Specifically:

- Every service lives in its own folder under `services/`.
- Services expose a typed public API (a TypeScript interface) and **never** import each other's internals.
- Services communicate only via (a) the typed module API for synchronous calls, or (b) BullMQ queues for async work.
- Every service owns its own tables and its own queues.

When a service needs to be extracted (e.g., the AI extraction service is now 80% of CPU), the lift is small: replace the in-process module call with an HTTP/gRPC call, redeploy. No business logic changes.

This is the same discipline you'd impose if you were really running microservices, minus the operational tax.

## High-level system diagram

```
                  ┌──────────────────┐    ┌──────────────────┐
                  │  Mobile (Expo)   │    │  Web (Next.js)   │
                  └────────┬─────────┘    └────────┬─────────┘
                           │ REST + WS              │ REST + SSR
                           ▼                        ▼
              ┌─────────────────────────────────────────────┐
              │         apps/api (Fastify, single deploy)   │
              │ ┌──────────┬──────────┬──────────┬────────┐ │
              │ │ auth     │ trip     │ media    │ ...etc │ │
              │ │ module   │ module   │ module   │        │ │
              │ └──────────┴──────────┴──────────┴────────┘ │
              └────┬──────────────┬──────────────┬─────────┘
                   │              │              │
                   ▼              ▼              ▼
        ┌──────────────┐  ┌──────────────┐  ┌──────────────┐
        │ Postgres     │  │ Redis (BullMQ│  │ Supabase     │
        │ (Supabase)   │  │ + cache)     │  │ Realtime     │
        └──────────────┘  └────┬─────────┘  └──────────────┘
                               │ jobs
                               ▼
                  ┌─────────────────────────────┐
                  │ apps/ai-worker (Python)     │
                  │ Celery consumer for heavy   │
                  │ AI extraction work          │
                  └─────────┬───────────────────┘
                            │ Claude API, Google Places,
                            │ Mapbox, OCR libs
                            ▼
                  ┌─────────────────────────────┐
                  │ External services           │
                  │ (Anthropic, Google, Mapbox, │
                  │ Booking.com affiliates,     │
                  │ Razorpay, Twilio, Resend)   │
                  └─────────────────────────────┘
```

## The 13 services and their responsibilities

### 1. `auth-service`
- OTP issue + verify (phone + email)
- JWT mint + rotation
- Session tracking (device + IP + UA)
- Plan tier + entitlements
- Plan gate functions (`assertCanCreateTrip`, etc.)

**Owns tables**: `users`, `user_profiles`, `user_sessions`, `otp_attempts`.

**Public API** (called from other modules):
```ts
authModule.requireUser(request): User
authModule.getEntitlements(userId): Entitlements
authModule.assertCanCreateTrip(userId): void  // throws PlanLimitError
```

### 2. `trip-service`
- Trip CRUD
- Trip state machine (draft → processing → ready → editing → optimizing → locked → archived)
- Trip days, items, ordering
- Trip share links

**Owns tables**: `trips`, `trip_days`, `trip_items`, `trip_collaborators`, `trip_shares`.

**Public API**:
```ts
tripModule.createTrip(userId, input): Trip
tripModule.getTrip(userId, tripId): Trip
tripModule.advanceState(tripId, to): Trip
tripModule.addItem(tripId, dayId, item): TripItem
```

### 3. `media-service`
- Validate URL (Instagram, YouTube)
- Create `media_assets` record
- Queue media-ingest job
- Track ingestion status
- Handle retries + failure states

**Owns tables**: `media_assets`.

**Public API**:
```ts
mediaModule.attachUrlToTrip(tripId, url): MediaAsset
mediaModule.getMediaForTrip(tripId): MediaAsset[]
```

**Queue producer**: `media-ingest`.

### 4. `ai-extraction-service` (TypeScript orchestrator)
- Consumes `media-ingest` jobs.
- Calls Python `ai-worker` over HTTP for the heavy work.
- Stores `ai_extractions` rows with confidence-scored place candidates.
- Emits `place-enrichment` job for each candidate.

**Owns tables**: `ai_extractions`.

**Public API**:
```ts
aiExtractionModule.getExtractionForMedia(mediaId): AIExtraction
```

### 5. `place-enrichment-service`
- Resolves a place candidate to a real place (geocoding + Google Places).
- Fetches metadata (hours, photos, ratings).
- Deduplicates against existing places.
- Enriches user vibe signals (e.g., "this place is mostly about food").

**Owns tables**: `places`, `place_aliases`, `place_images`, `place_categories`.

**Public API**:
```ts
placeModule.findOrCreate(candidate): Place
placeModule.getById(placeId): Place
placeModule.search(query, near): Place[]
```

### 6. `personalization-service`
- Reads/writes user vibe profile.
- Computes affinity scores for places given a user.
- Maintains `user_place_signals` (implicit + explicit signals).
- Runs the ranking formula (config-driven).

**Owns tables**: `personalization_profiles`, `user_place_signals`.

**Public API**:
```ts
personalizationModule.scorePlace(userId, placeId, context): Score
personalizationModule.recordSignal(userId, placeId, type, weight): void
personalizationModule.getProfile(userId): Profile
```

### 7. `itinerary-engine`
- Pulls extractions for a trip's media.
- Clusters places by city / region.
- Allocates places to days (constraint-satisfying).
- Chooses meal slots, viewpoint slots, etc.
- Calls routing for each day.
- Writes `trip_items`.

**Owns tables**: none (writes via `trip-service` and `routing` APIs).

**Public API**:
```ts
itineraryEngine.buildForTrip(tripId): TripPlan
```

This is the **most complex module**. See section "Itinerary engine internals" below.

### 8. `routing-engine`
- Distance + travel time matrix (Mapbox + Google).
- Greedy initial seed.
- 2-opt optimization with time-window constraints.
- Returns ordered items + travel chips.

**Owns tables**: `routing_cache` (URL hash → matrix result).

**Public API**:
```ts
routingEngine.optimizeDay(items, mode): OptimizedDay
routingEngine.getDistance(a, b, mode): number
```

### 9. `stay-service`
- Pulls stay candidates from affiliate APIs (Booking.com, MakeMyTrip, Agoda).
- Ranks by trip centroid, vibe, budget, user signals.
- Generates affiliate-tagged links.

**Owns tables**: `stays`, `stay_offers`, `stay_rankings`.

**Public API**:
```ts
stayModule.recommendForTrip(tripId): RankedStay[]
stayModule.generateAffiliateLink(stayId, partnerId, userId, tripId): string
```

### 10. `collaboration-service`
- Manages trip collaborators + permissions.
- Issues Supabase Realtime auth tokens.
- Server-side validation of collab edits.
- Conflict resolution (yjs CRDT for ordering, LWW for fields).

**Owns tables**: `collaboration_sessions`, `trip_comments`.

**Public API**:
```ts
collabModule.invite(tripId, userIdOrEmail, role): Invite
collabModule.acceptInvite(inviteToken, userId): void
collabModule.issueRealtimeToken(userId, tripId): string
```

### 11. `booking-service`
- Tracks affiliate impressions, clicks, conversions.
- Webhook receiver for partner conversion notifications.
- Attribution windows.
- Revenue ledger.

**Owns tables**: `affiliate_events`, `affiliate_partners`, `revenue_ledger`.

**Public API**:
```ts
bookingModule.recordImpression(stayId, userId, tripId): void
bookingModule.handleClick(stayId, userId, tripId): RedirectUrl
bookingModule.recordConversion(partnerId, payload): void
```

### 12. `notification-service`
- Push (Expo Push Notifications).
- Email (Resend).
- SMS (Twilio for OTP only).
- In-app inbox (writes `notifications` table).

**Owns tables**: `notifications`, `notification_preferences`.

**Public API**:
```ts
notify.push(userId, payload): void
notify.email(userId, template, vars): void
notify.inbox(userId, payload): void
```

### 13. `api-gateway`
- The Fastify app itself (`apps/api`).
- Auth middleware, rate limit, idempotency, logging, error mapper.
- Mounts all the service modules.
- Exposes versioned routes (`/v1/...`).

**Owns**: `idempotency_keys`, `rate_limit_buckets` (Redis-backed).

## Module API contract (the rule that lets us extract)

Every service module exports:

```ts
// services/<name>/index.ts
import { FastifyInstance } from 'fastify'

export interface <Name>Module {
  // public methods called by other modules
}

export function register<Name>Module(app: FastifyInstance): <Name>Module {
  // 1. mount HTTP routes
  // 2. wire queue consumers
  // 3. return the public API object
}
```

Other modules call this:
```ts
const trip = registerTripModule(app, { auth, place, personalization })
// later, in a route or another module:
await trip.createTrip(userId, input)
```

**Key property**: the `<Name>Module` interface is the same shape as a future HTTP/gRPC client. When we extract `trip-service`, the only change is `registerTripModule` returns a network client instead of an in-process implementation. Callers don't change.

## Synchronous vs async — when to use what

### Synchronous (in-process module call)
- Auth check on every request.
- Reading entitlements.
- Reading a trip / place by ID.
- Writing trip items (cheap, idempotent).

### Async (BullMQ job)
- Media ingestion (slow, retries needed).
- AI extraction (LLM calls + frame sampling, 30-90s).
- Place enrichment (Google Places latency, deduplication).
- Stay recommendation refresh (recompute per trip).
- Sending push/email (don't block API on Apple/Google/Resend).
- Webhook ingestion (don't block partner with our processing).

Rule of thumb: **anything > 300ms or with a third-party API call goes async.**

## Queue topology

```
media-ingest         → ai-extraction         (one media → one extraction)
ai-extraction        → place-enrichment       (one extraction → N candidates)
place-enrichment     → trip-itinerary-rebuild (one trip's enrichments done → rebuild trip)
trip-itinerary-rebuild → routing-optimize     (per day)
routing-optimize     → stay-refresh           (when itinerary updated)
notification-send    → expo/resend/twilio     (terminal queue)

Webhooks-in:         (separate queue, slow consumer)
booking-webhook      → revenue-ledger-write
```

Each queue has:
- Concurrency limit (configurable per env).
- Exponential backoff with jitter.
- Max attempts (5 by default).
- Dead-letter queue (`<name>-dead`).
- DLQ depth alarm (BetterStack alert).

## Data flow — the "paste a reel" path (the canonical flow)

1. **Mobile** → `POST /v1/trips/:tripId/media` with `{ url }`.
2. **API gateway**: auth → rate limit → idempotency → call `mediaModule.attachUrlToTrip(...)`.
3. **media-service**: validate URL, insert `media_assets` row (status=`pending`), enqueue `media-ingest` job.
4. **API** returns 202 + the `MediaAsset` (optimistic).
5. **media-ingest worker** (in-process at launch): fetch metadata via oEmbed, update row → `status=fetched`, enqueue `ai-extraction`.
6. **ai-extraction worker**: POST to Python `ai-worker` `/extract` endpoint with media URL + asset ID.
7. **Python worker**: download (yt-dlp for YT, oEmbed + caption parsing for IG), sample frames, OCR, vision, candidate generation, return JSON.
8. **ai-extraction worker** stores `ai_extractions` row with candidates, enqueues N `place-enrichment` jobs.
9. **place-enrichment worker** (per candidate): geocode, query Google Places, dedupe vs existing `places`, write/update `places` row.
10. When all candidates for a trip's media are processed → enqueue `trip-itinerary-rebuild` (with debounce).
11. **itinerary-engine**: pulls all enriched places for the trip, clusters, allocates to days, calls `routing-engine`, writes `trip_items`.
12. **routing-engine**: builds time-window-aware optimal day routes.
13. **stay-service** also subscribed to `trip-itinerary-rebuild` events → recompute stay recs.
14. **collaboration-service** publishes a Realtime event on `trip:<tripId>` channel → mobile app updates.
15. **notification-service** sends push: "Goa trip is ready 🌴".

Throughout, each step has a `correlationId` propagating from the original HTTP request, so we can trace a paste-to-itinerary across all queues + workers.

## State machine — trip

```
                ┌─────────┐
                │  draft  │ user manually created or just attached reels
                └────┬────┘
                     │ user taps "Generate"
                     ▼
                ┌─────────────┐
                │ processing  │ ai-extraction → enrichment → itinerary
                └────┬────────┘
                     │ all jobs complete + items written
                     ▼
                ┌─────────┐                  ┌─────────┐
                │  ready  │ ◄──────────────► │ editing │ live collab session active
                └────┬────┘                  └─────────┘
                     │ user taps "Optimize"
                     ▼
                ┌────────────┐
                │ optimizing │ routing rerun
                └────┬───────┘
                     │ done
                     ▼
                ┌─────────┐
                │  ready  │
                └────┬────┘
                     │ trip start day - 1 (cron)
                     ▼
                ┌─────────┐
                │  locked │ travel mode, read-only edits
                └────┬────┘
                     │ trip end + 7 days (cron)
                     ▼
                ┌──────────┐
                │ archived │ soft-archived, recallable
                └──────────┘
```

Implementation: a single `state` column + `state_changed_at`. Transitions go through `tripModule.advanceState(tripId, to)` which validates legal transitions, writes audit row, and emits an event.

## Performance & scaling thresholds

We design for **1M users / 100K daily itineraries / <2s trip load** as stated. Realistic milestones at which we revisit architecture:

| Trigger | Action |
|---|---|
| API p99 > 1s sustained 1h | Profile, add caching, consider read replicas |
| Postgres CPU > 70% sustained | Move analytics queries to read replica; add covering indexes |
| Redis memory > 70% | Tune BullMQ retention; move some caches to Postgres |
| AI worker queue depth > 1K sustained | Add a second AI worker instance |
| Single service > 40% of overall API CPU | **Extract to its own deploy** (the moment microservices stop being a shape and become real) |
| MAU > 250K | Hire #2 (full-stack engineer); consider read replicas |
| MAU > 1M | Hire DevOps; move to k8s on Render or GCP |

We do not try to be ready for 100x scale today. The shape lets us get there in a week of work when needed, instead of a quarter.

## Caching strategy

| What | Where | TTL | Eviction |
|---|---|---|---|
| Place by ID | Redis | 24h | LRU |
| Geocode lookup (`query → place`) | Redis | 7d | LRU |
| Distance matrix (`a→b`) | Postgres `routing_cache` | 14d | scheduled cron |
| Reel metadata (oEmbed) | Postgres on `media_assets` | indefinite | on user delete |
| Frame samples + OCR | Local disk on AI worker, then S3 (24h) | 24h | scheduled |
| User entitlements | Request-scoped (no cross-request cache) | per request | n/a |
| Stay recommendations | Postgres `stay_rankings`, recomputed on trip change | invalidate on event | n/a |

Never cache user-personalized rankings between users. Never cache responses that include affiliate URLs (each must be tagged uniquely per user/trip).

## Itinerary engine internals

This is the algorithmic crown jewel. It runs as a single async job per trip.

### Inputs
- Trip metadata: dates, destination, pace, vibe override.
- User personalization profile.
- All enriched places linked to this trip via media.
- Optional: user-pinned must-do items.

### Steps

1. **Filter**: drop low-confidence candidates (confidence < 0.5).
2. **Cluster**: K-means or DBSCAN on lat/lng → city/region groups (typical: 1-3 clusters per trip).
3. **Allocate days to clusters**: based on cluster size + intra-cluster popularity.
4. **Per-cluster, per-day**: select N items where N = pace_to_count(pace).
   - Greedy fill: sort by personalization score × popularity × reel-frequency, descending.
   - Subject to constraints: opening hours, max items per day, max travel time per day.
5. **Add structural items**: meals (lunch ~13:00, dinner ~20:00), check-in slot, return-to-stay slot.
6. **Routing**: per day, call `routingEngine.optimizeDay(items)`.
7. **Write trip_items**: in optimized order, with computed time windows.
8. **Emit events**: `trip:itinerary:built` for downstream (stay recs, notifications).

### Personalization score formula
```
score = w1 * userAffinity(user, place)
      + w2 * reelFrequency(trip, place)
      + w3 * globalPopularity(place)
      - w4 * distancePenalty(place, cluster_centroid)
      + w5 * freshness(place)  // recently added to catalog gets a small boost
```
Weights are config-driven (`config/personalization.yaml`), tunable without redeploy via Supabase config table later.

### Constraint satisfaction
- Hard constraints: opening hours (don't put a 9am temple at 7pm), max 1 stay per night, no double-booked slots.
- Soft constraints: pace (preferred items/day), max travel time/day, vibe match.
- If hard constraint violated, drop the item; if soft constraint violated, log it and let user see + override.

### Failure modes
- Not enough places extracted: fall back to top-N from cluster's global popularity, mark as "we filled gaps".
- All candidates low confidence: don't generate; tell user.
- One cluster has 90% of places, another has 10%: weighted day allocation; never equal split.

## Real-time collaboration internals

- Supabase Realtime channel per trip: `trip:<tripId>`.
- Two kinds of broadcasts:
  - **Presence**: who's looking, with cursor position.
  - **Mutations**: server-validated changes broadcast post-write.
- Conflict resolution:
  - **Item field edits** (title, time): last-write-wins, with timestamps.
  - **Item ordering within a day**: yjs document on the client, server stores resulting order on save.
- Authorization: Supabase RLS on `trip_items` (user must be a collaborator). Realtime tokens are scoped to channels they own.

We do **not** roll our own WebSocket server. Supabase Realtime is good enough through 250K MAU.

## Security architecture

### AuthN
- Phone OTP (Twilio) or email OTP (Resend).
- JWTs: HS256 with 15-min access token, 30-day refresh token.
- Refresh tokens are rotated on every refresh. Old token immediately invalidated.
- Refresh tokens stored hashed in `user_sessions` (so a DB leak doesn't grant access).

### AuthZ
- Postgres RLS policies on every user-scoped table.
- Service-layer checks via `assertCanCreateTrip(userId)`-style guards.
- Admin endpoints behind separate `is_admin` flag + IP allowlist (Vercel).

### Data protection
- Postgres at rest: Supabase encrypted by default (AES-256).
- Connections: TLS only.
- PII fields (phone, email) tagged in code; never logged at info+.
- DPDP Act compliance: see `10_LEGAL_COMPLIANCE.md`.

### Rate limiting
- Per-user, per-route on every mutation.
- Key: `userId + routeId`.
- Redis-backed token bucket.
- Defaults: 60 req/min per user, 600 req/hour. Auth endpoints stricter (5/min for OTP request).

### Idempotency
- All POST endpoints that create resources require `Idempotency-Key` header.
- Stored in `idempotency_keys` table, 24h retention.
- Replay returns the original response.

### Signed media URLs
- We don't store reel media. We store our own derived assets (frame samples, OCR text) in Supabase Storage with signed URLs (5-min TTL).

## Observability

- **Logs**: pino → stdout → BetterStack. Structured, with `correlationId`, `userId`, `tripId` where relevant.
- **Errors**: Sentry on API, mobile, web. Source maps uploaded in CI.
- **Metrics**: Prometheus client on Fastify exposing `/metrics` (scraped by Grafana Cloud free tier).
- **Tracing**: OpenTelemetry SDK, exporter to Honeycomb (paid but cheap at our scale; free tier is enough at MVP).
- **Product analytics**: Posthog (self-hosted optional, cloud at launch).
- **Uptime**: BetterStack monitors hitting `/health` every 30s.

Dashboards we always look at:
- API p50/p95/p99 latency by route.
- Queue depth + DLQ depth per queue.
- LLM cost per day.
- Itinerary generation success rate.
- Active subscriptions, MRR.

## Configuration management

Three layers:
1. **Static config** in `packages/config` (compile-time): defaults for personalization weights, queue concurrency, etc.
2. **Env vars**: secrets, hostnames, feature flags. Loaded + validated by Zod at boot.
3. **Runtime config table** (`app_config`): for things we want to change without redeploy (personalization weights, trial length, paywall copy A/B). Cached 60s in-process.

Never put secrets in code. Never put endpoint URLs in code. Use env.

## Feature flags

Simple, free, owned by us. `app_config.flags` JSONB column, evaluated server-side, per-user when needed.

```ts
flags.isEnabled('multiCityClustering', { userId })
```

Used for:
- Phased rollout (e.g., first 10% of users see Phase 11 collab UI).
- A/B testing copy.
- Kill-switch for problematic features.

## CI/CD outline

- GitHub Actions on push and PR.
- PR pipeline: install → lint → typecheck → unit tests → build → integration tests → preview deploy.
- main pipeline: above + e2e tests (Playwright on web, Detox on mobile) + production deploy.
- Migrations applied in CI before service deploy (Drizzle).

See `07_DEPLOYMENT.md` for full CI YAML.

## When we extract a service

Concrete process when (e.g.) `ai-extraction-service` outgrows the monolith:

1. Move `services/ai-extraction/` to a new repo (or new `apps/ai-extraction-deploy/`).
2. Same code, but `registerAIExtractionModule` is replaced by an HTTP server (`apps/ai-extraction-deploy/src/server.ts`).
3. In `apps/api`, replace the import with an HTTP client (`packages/clients/ai-extraction/index.ts`) that satisfies the same `AIExtractionModule` interface.
4. Run both implementations behind a feature flag for 1 week. Compare results.
5. Cut over.

Total work: ~3-5 days for an experienced engineer, because we never coupled internals.

## What we don't do (and why)

- **No Kubernetes at launch.** Railway + Vercel are simpler, cheaper, and run our scale.
- **No Kafka.** BullMQ + Redis covers our throughput. Consider Kafka or Redpanda only at >50K events/min sustained.
- **No CRDT server-side beyond yjs in-memory.** Server stores final state; clients use yjs in the editor only.
- **No GraphQL.** REST + Zod + typed clients gets us 95% of GQL's benefit at 5% of the complexity.
- **No service mesh.** We have one service to launch.
- **No multi-region.** Supabase + Vercel give us good global latency from a single region (Mumbai for India). Multi-region in V3.

## Decision log (update this file as decisions evolve)

| Date | Decision | Rationale |
|---|---|---|
| 2026-04-27 | Modular monolith over microservices day 1 | Solo founder, ops cost, extraction path preserved |
| 2026-04-27 | Supabase over self-hosted Postgres | Auth, storage, realtime, RLS — bundled and cheap |
| 2026-04-27 | Drizzle over Prisma | Faster, no engine, better TS inference |
| 2026-04-27 | BullMQ + Redis over Kafka | Adequate; cheaper; simpler |
| 2026-04-27 | Python worker for AI (not TS) | Vision libs (PIL, OpenCV, EasyOCR) much better in Python |
| 2026-04-27 | Mapbox + Google Places (not just Google) | Mapbox better directions/UI, Google better place data — hybrid wins |
| 2026-04-27 | Razorpay primary (India), Stripe secondary | India payments + UPI handled cleanly |
| 2026-04-27 | Expo (managed workflow) over bare RN | Solo founder velocity; can eject if EAS isn't enough |
