# Voyago — Claude Code Project Instructions

> **You are Claude Code. Read this file first, every session.** It tells you what Voyago is, the conventions to follow, and where to look for everything else.

## What we're building

**Voyago** turns Instagram and YouTube travel reels into personalized, optimized trip itineraries.

User flow in one sentence: paste a reel link → AI extracts places + vibe → engine builds a day-by-day itinerary with stays, routing, and timing → user edits with friends in real time → user books stays/activities through affiliate links.

Target: Gen-Z and millennial Indian travelers (launch market), then global English markets.

## Read these docs in order, the first time

1. `README.md` — one-page blueprint; the rest of the docs at a glance.
2. `docs/01_BUSINESS_PLAN.md` — what the business is, how it makes money, what numbers to hit.
3. `docs/02_PRODUCT_SPEC.md` — every screen, every flow, every state.
4. `docs/03_ARCHITECTURE.md` — modular monolith with microservice-shaped boundaries; the most load-bearing doc for engineering.
5. `docs/04_DATABASE.md` — every table, every migration, every index. Source of truth for schema.
6. `docs/05_API_CONTRACTS.md` — every endpoint, request/response shape, error codes, idempotency rules.
7. `docs/06_PHASES.md` — phase-by-phase build plan (1 → 13). **Build in order. Do not skip phases.**
8. `docs/07_DEPLOYMENT.md` — environments, CI/CD, infra-as-code, runbooks.
9. `docs/08_GO_TO_MARKET.md` — launch + growth (read for product context, not for code).
10. `docs/09_AI_PROMPTS.md` — exact prompts for extraction, personalization, summarization.
11. `docs/10_LEGAL_COMPLIANCE.md` — DPDP Act, Instagram/YouTube ToS boundaries. **Do not violate these.**

## Project conventions — non-negotiable

### Repository layout
This is a **pnpm + Turborepo monorepo**. Even though we deploy as a modular monolith, the code is organized by service boundary.

```
voyago/
  apps/
    web/                # Next.js 15 (App Router) — marketing + admin + web app
    mobile/             # Expo (React Native) — primary client
    api/                # Fastify — single deployed API gateway, mounts all service modules
    ai-worker/          # Python 3.12 + FastAPI + Celery — AI extraction worker
  services/             # Service modules. Each has its own routes, controllers, services, repos, tests.
    auth/
    trip/
    media/
    ai-extraction/      # TS orchestrator — calls Python ai-worker
    place-enrichment/
    personalization/
    itinerary-engine/
    routing/
    stay/
    collaboration/
    booking/
    notification/
  packages/
    shared-types/       # Zod schemas, TS types — single source of truth
    db/                 # Drizzle ORM + Supabase client, migrations
    config/             # Env loading + validation (zod), feature flags
    logger/             # pino logger w/ correlation IDs
    queue/              # BullMQ wrapper
    test-utils/
  infrastructure/
    docker/
    k8s/                # scaffolded but not used at launch
    terraform/          # optional, scaffolded
  docs/                 # All planning docs
```

Each `services/<name>/` exposes a single `index.ts` that registers Fastify routes + provides a typed module API. **Other services NEVER import each other's internals — only the public module API.** This is what lets us extract them later.

### TypeScript
- Strict mode everywhere. `strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`.
- No `any`. If you need an escape hatch, use `unknown` and narrow.
- Zod at every external boundary (HTTP body, query, env, queue payload).
- Exported types live in `packages/shared-types`. Internal types stay in the service.

### Style
- ESLint + Prettier, configs in `packages/config`.
- File names: `kebab-case.ts`. Class names: `PascalCase`. Functions/vars: `camelCase`. Env vars: `SCREAMING_SNAKE`.
- One thing per file. Big files (>300 lines) get split.
- No default exports except for Next.js pages and Expo screens.

### Tests
- Vitest for TypeScript unit + integration tests.
- Pytest for Python.
- Every service has `__tests__/` colocated. Coverage gate at 70% lines on CI for changed files (not global).
- Integration tests use a real Postgres (Supabase local) — no mocking the DB.
- Contract tests live in `packages/shared-types/__tests__` and validate that services match shared Zod schemas.

### Git
- Conventional Commits: `feat(trip): add multi-city clustering`.
- Branches: `feat/<phase>-<slug>`, `fix/<slug>`, `chore/<slug>`.
- One PR per phase task. Squash-merge to `main`.
- `main` is always deployable. Preview deploys per PR via Vercel + Railway.

### Errors + logging
- All errors thrown inside the API are subclasses of `AppError` (in `packages/shared-types/errors`). They carry `code`, `httpStatus`, `userMessage`.
- Never leak DB errors or stack traces to the client.
- Every log line includes `correlationId` (set by Fastify hook from `x-correlation-id` header or generated UUID v7).
- Use `logger.info({ ...ctx }, 'human readable message')` — context object first, message second. Never string-interpolate context into the message.

### Database
- Postgres on Supabase. Drizzle ORM is the only way to talk to the DB from TS.
- Every table has: `id` (uuid, primary), `created_at`, `updated_at`, `deleted_at` (nullable for soft delete where called for in `04_DATABASE.md`).
- Migrations live in `packages/db/migrations/` and are applied via `drizzle-kit migrate` in CI before deploy.
- **Never write raw SQL in services.** Use Drizzle. Exceptions for analytics-only queries flagged in code review.
- Row Level Security (RLS) is **on** for every user-scoped table. Policies live next to migrations.

### Async work
- Anything taking >300ms or doing a third-party API call goes through BullMQ.
- Queues: `media-ingest`, `ai-extraction`, `place-enrichment`, `routing`, `notification`.
- Every job is idempotent. Job ID is derived from inputs (hash) so retries don't double-execute.
- Dead letter queue per main queue. Alert when DLQ depth > 10.

### Security
- JWTs are short-lived (15 min access, 30 day refresh). Refresh tokens are rotated every use; old token is revoked.
- All user input passes through Zod before touching anything.
- Rate limit per user on every mutation endpoint (`@fastify/rate-limit`).
- Idempotency keys required on all POST that create resources (header: `Idempotency-Key`).
- Never log PII (email, phone, full names beyond first name) at info level. Use `redact` paths in pino.

### Free tier enforcement
- Free users: max **3 lifetime itineraries**, basic AI, no real-time collab, standard recs.
- Limits enforced at the **service layer**, not the API layer — so they hold even when called from internal jobs.
- Plan check is a single function: `assertCanCreateTrip(userId)` lives in `services/auth/plan-gates.ts`. Use it everywhere.

## How to work in this repo

### Starting a new phase
1. Read the phase section in `docs/06_PHASES.md` end to end.
2. Re-read the relevant chunks of `04_DATABASE.md` and `05_API_CONTRACTS.md`.
3. Write migrations first, then types in `shared-types`, then service code, then route, then tests, then wire into `apps/api`.
4. Update the manual test checklist in `docs/06_PHASES.md` if you add/change behavior.
5. Don't move to the next phase until the manual checklist passes locally.

### Modifying an existing phase
- If you're changing a public API surface (HTTP route or module export), update `05_API_CONTRACTS.md` in the **same** PR. The doc is the contract.
- Migrations are append-only. Never edit a merged migration. Create a new one.

### When in doubt
- Architecture question: `docs/03_ARCHITECTURE.md` → if not answered, default to "loosely coupled, easy to extract".
- Schema question: `docs/04_DATABASE.md` → if not answered, prefer normalization + an index.
- API shape question: `docs/05_API_CONTRACTS.md` → if not answered, REST + Zod, return `{ data, meta }` on success and `{ error: { code, message } }` on failure.
- Product question: `docs/02_PRODUCT_SPEC.md` → if not answered, **ask the human, don't guess**.

### What NOT to do
- Don't introduce a new framework or library without updating `docs/03_ARCHITECTURE.md` and getting human approval.
- Don't change the modular boundaries (the `services/` structure) without updating `docs/03_ARCHITECTURE.md`.
- Don't bypass plan gates.
- Don't store Instagram/YouTube media on our infrastructure beyond transient processing — see `docs/10_LEGAL_COMPLIANCE.md`.
- Don't merge a phase without ticking all manual test boxes.

## Tech stack at a glance

| Layer | Choice | Why |
|---|---|---|
| Mobile | Expo (React Native) | Fastest path to iOS+Android with one codebase |
| Web | Next.js 15 App Router | Marketing + admin + lightweight web client |
| API | Fastify + TypeScript | Faster than Express, great plugin ecosystem, schema validation built in |
| DB | Postgres on Supabase | Auth, storage, realtime, RLS — all in one |
| ORM | Drizzle | Type-safe, fast, no Prisma engine overhead |
| Queue | BullMQ + Upstash Redis | Free tier covers MVP |
| AI worker | Python 3.12 + FastAPI + Celery | Frame extraction, OCR, vision models |
| LLM | Claude (Sonnet 4.6 for extraction, Haiku 4.5 for personalization) | Best vision + reasoning at price point |
| Vision/OCR | Tesseract + EasyOCR locally; Claude vision for landmark hints | Cost control |
| Maps | Google Places + Mapbox (driving directions) | Best India coverage |
| Realtime | Supabase Realtime (Phoenix Channels) | Don't roll our own WebSocket layer |
| Payments | Razorpay (India), Stripe (global) | UPI + cards |
| Affiliates | MakeMyTrip, Booking.com, Agoda, EaseMyTrip, GetYourGuide | India-first stays + activities |
| Hosting | Vercel (web), Railway (API + Python worker), Supabase (DB) | Solo-founder cost profile |
| Monitoring | Sentry + BetterStack + Posthog | Errors, uptime, product analytics |

## When the human asks "what should I do next?"

Answer with the next un-checked item from `docs/06_PHASES.md`. Do not improvise scope.
