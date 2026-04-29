# 07 — Voyago Deployment

> Environments, CI/CD, infra-as-code, secrets, runbooks, on-call, scaling. Optimized for solo founder + Claude Code; battle-tested patterns where they don't cost extra.

## Environments

We run three environments. Same code, different config. No special branches per env.

| Env       | URL                            | Branch                       | DB                       | Purpose              |
| --------- | ------------------------------ | ---------------------------- | ------------------------ | -------------------- |
| `dev`     | localhost                      | feature branches             | local Postgres in Docker | active development   |
| `staging` | `*-staging.voyago.app`         | `main` (auto-deploy on push) | Supabase staging project | pre-prod smoke + e2e |
| `prod`    | `voyago.app`, `api.voyago.app` | `main` after manual promote  | Supabase prod project    | real users           |

`prod` deploys are gated by a GitHub Actions manual approval step on the `release` workflow. We never auto-promote.

## Hosting topology

| Component          | Provider          | Region                                       | Why                                          |
| ------------------ | ----------------- | -------------------------------------------- | -------------------------------------------- |
| Web (Next.js)      | Vercel            | global edge, primary `bom1`                  | best DX, free tier covers MVP                |
| API (Fastify)      | Railway           | `asia-southeast1` (Singapore) closest to BOM | always-on, simple, cheap                     |
| AI Worker (Python) | Railway           | `asia-southeast1`                            | colocated with API for low LLM-bound latency |
| Postgres           | Supabase          | `ap-south-1` (Mumbai)                        | DPDP residency + low latency for India users |
| Redis              | Upstash           | `ap-south-1`                                 | colocated with DB                            |
| Object storage     | Supabase Storage  | `ap-south-1`                                 | bundled                                      |
| Cron               | Railway cron jobs | `asia-southeast1`                            | adequate; no extra service                   |

Why not single-cloud (AWS/GCP)? At our scale and with one operator, the bundled stack (Vercel + Railway + Supabase + Upstash) saves us 30-50 hours/month of ops. We can move later if economics or compliance demand it.

## Domain & DNS

- Registrar: Namecheap.
- DNS: Cloudflare (free tier — also gets us DDoS protection + a CDN we don't have to think about).

Records:

```
voyago.app                     A      → Cloudflare proxy → Vercel
www.voyago.app                 CNAME  → cname.vercel-dns.com (proxied)
api.voyago.app                 CNAME  → <railway-app>.up.railway.app
api-staging.voyago.app         CNAME  → <railway-staging>.up.railway.app
ai-worker.internal.voyago.app  CNAME  → private; firewalled to API only via Railway private networking
```

TLS: automatic via Cloudflare/Vercel/Railway. No manual cert management.

## Secrets management

- **GitHub Actions**: repo secrets for CI (only the bare minimum for staging deploys).
- **Vercel**: env vars in dashboard, separate per env.
- **Railway**: env vars per service, per env.
- **Supabase**: project settings.
- **1Password vault** "Voyago" — source of truth, shared with future hires when relevant.

**Rules:**

- No secrets in `.env.example` (placeholders only).
- No secrets in code, git history, or Slack.
- Rotate JWT_SECRET every 90 days. Refresh tokens are forced-invalidated on rotation.
- Anthropic / Google / Mapbox keys: separate keys per environment so we can revoke staging without affecting prod.

## CI/CD

### Pipelines

GitHub Actions workflows live in `.github/workflows/`:

```
ci.yml              # runs on PR + push: lint, typecheck, test, build, integration tests
deploy-staging.yml  # runs on push to main: migrations + staging deploy
deploy-prod.yml     # manual workflow: prod migrations + prod deploy
mobile-build.yml    # EAS Build for iOS+Android, on tag push
release-notes.yml   # auto-changelog from Conventional Commits
```

### `ci.yml` (full reference)

```yaml
name: ci
on:
  pull_request: {}
  push:
    branches: [main]

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true

jobs:
  build-test:
    runs-on: ubuntu-latest
    timeout-minutes: 25
    services:
      postgres:
        image: postgres:16
        env: { POSTGRES_PASSWORD: postgres, POSTGRES_DB: voyago }
        ports: ['5432:5432']
        options: >-
          --health-cmd pg_isready --health-interval 5s --health-timeout 5s --health-retries 5
      redis:
        image: redis:7
        ports: ['6379:6379']
    env:
      DATABASE_URL: postgresql://postgres:postgres@localhost:5432/voyago
      REDIS_URL: redis://localhost:6379
      JWT_SECRET: test-secret-not-for-prod
      ANTHROPIC_API_KEY: dummy
      NODE_ENV: test
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v3
        with: { version: 9 }
      - uses: actions/setup-node@v4
        with: { node-version: 20, cache: 'pnpm' }
      - run: pnpm install --frozen-lockfile
      - run: pnpm db:migrate # apply Drizzle migrations
      - run: pnpm turbo lint typecheck test build --concurrency=4
      - uses: actions/setup-python@v5
        with: { python-version: '3.12' }
      - run: pip install -r apps/ai-worker/requirements.txt
      - run: pytest apps/ai-worker
      - name: Upload Sentry source maps
        if: github.ref == 'refs/heads/main'
        run: pnpm sentry:upload
        env:
          SENTRY_AUTH_TOKEN: ${{ secrets.SENTRY_AUTH_TOKEN }}
```

### `deploy-staging.yml`

```yaml
name: deploy-staging
on:
  push:
    branches: [main]
concurrency:
  group: deploy-staging
  cancel-in-progress: false
jobs:
  migrate-and-deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v3
        with: { version: 9 }
      - uses: actions/setup-node@v4
        with: { node-version: 20 }
      - run: pnpm install --frozen-lockfile
      - name: Apply migrations to staging
        env: { DATABASE_URL: ${{ secrets.STAGING_DATABASE_URL }} }
        run: pnpm db:migrate
      - name: Deploy API to Railway (staging)
        run: railway up --service api-staging
        env: { RAILWAY_TOKEN: ${{ secrets.RAILWAY_TOKEN }} }
      - name: Deploy AI worker to Railway (staging)
        run: railway up --service ai-worker-staging
        env: { RAILWAY_TOKEN: ${{ secrets.RAILWAY_TOKEN }} }
      - name: Deploy Web to Vercel (staging)
        run: vercel --prod --token ${{ secrets.VERCEL_TOKEN }} --scope voyago --target staging
      - name: Smoke test
        run: pnpm smoke:staging
```

### `deploy-prod.yml` (manual)

```yaml
name: deploy-prod
on:
  workflow_dispatch:
    inputs:
      ref: { description: 'commit SHA or tag', required: true }
jobs:
  migrate-and-deploy:
    runs-on: ubuntu-latest
    environment:
      name: production              # GitHub environment with required reviewers
    steps:
      - uses: actions/checkout@v4
        with: { ref: ${{ inputs.ref }} }
      # ... same as staging but using PROD secrets
      # plus: tag the deploy in Sentry, post to internal slack
```

The GitHub `production` environment requires founder approval before the job runs. This is the gate that prevents accidental prod pushes.

## Migrations strategy

- Migrations live in `packages/db/migrations/<unix-ts>_<slug>.sql`.
- Drizzle generates new migrations: `pnpm db:generate`.
- Apply: `pnpm db:migrate` runs `drizzle-kit migrate`.
- Migrations run **before** service deploy in CI. If migration fails, deploy is aborted.
- Migrations are append-only — never edit a merged file. Backfills are separate migrations.
- Long-running migrations get a guard: `SET lock_timeout='5s'`. If they fail, retry off-hours.
- Destructive changes (DROP COLUMN, DROP TABLE) wait at least one full release after the code stops reading them.
- We never have "migration windows" — Supabase + our patterns let us migrate online.

## Mobile build & release

We use Expo Application Services (EAS).

```
eas.json
  build:
    development: { distribution: internal, channel: dev }
    preview:     { distribution: internal, channel: staging }
    production:  { autoIncrement: true,    channel: production }
```

### Cadence

- **Internal builds**: every commit to `main` (TestFlight + Internal Track Google Play) via `mobile-build.yml`.
- **Public release**: every Friday at 3pm IST. Bug fixes can ship out-of-cycle.
- **Over-the-air updates** via EAS Update for non-native changes (JS bundle only).

### `mobile-build.yml` outline

```yaml
on:
  workflow_dispatch:
    inputs:
      profile: { description: 'preview|production', required: true }
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20 }
      - run: npm i -g eas-cli
      - run: eas build --platform all --profile ${{ inputs.profile }} --non-interactive
        env: { EXPO_TOKEN: ${{ secrets.EXPO_TOKEN }} }
      - run: eas submit --platform all --profile ${{ inputs.profile }} --non-interactive
        if: inputs.profile == 'production'
```

### Codepush-style updates

For minor JS-only fixes, `eas update --channel production --message "..."` rolls out without a store review. Keep this rare; users don't expect silent updates.

## Container & runtime config

API and AI worker have Dockerfiles for parity with prod.

`apps/api/Dockerfile`:

```dockerfile
FROM node:20-alpine AS base
RUN corepack enable
WORKDIR /app
COPY pnpm-lock.yaml package.json pnpm-workspace.yaml turbo.json ./
COPY apps/api/package.json apps/api/
COPY packages packages/
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter api build

FROM node:20-alpine
WORKDIR /app
RUN corepack enable
COPY --from=base /app/apps/api/dist ./dist
COPY --from=base /app/apps/api/package.json ./package.json
COPY --from=base /app/node_modules ./node_modules
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://localhost:4000/health || exit 1
CMD ["node","dist/server.js"]
```

`apps/ai-worker/Dockerfile`:

```dockerfile
FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg tesseract-ocr libgl1 git curl && rm -rf /var/lib/apt/lists/*
RUN curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp \
    && chmod a+rx /usr/local/bin/yt-dlp
WORKDIR /app
COPY apps/ai-worker/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY apps/ai-worker ./
EXPOSE 5050
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD curl -fs http://localhost:5050/health || exit 1
CMD ["uvicorn","app.main:app","--host","0.0.0.0","--port","5050","--workers","2"]
```

## Scaling thresholds & responses

| Trigger                         | Action                                                                            |
| ------------------------------- | --------------------------------------------------------------------------------- |
| API CPU > 70% sustained 15min   | Scale Railway to 2 replicas, enable session affinity off (we're stateless)        |
| AI worker queue depth > 1K      | Scale to 2 worker replicas                                                        |
| Postgres CPU > 70%              | Add Supabase read replica, route reads to it from API for non-mutation routes     |
| Redis memory > 70%              | Tune BullMQ retention (`removeOnComplete: { age: 24*3600, count: 5000 }`)         |
| Anthropic rate limit hit        | Throttle queue concurrency; alert; consider second org account                    |
| Single service > 40% of API CPU | Extract that service to its own deploy (architecture supports this)               |
| MAU > 250K                      | Hire #2; review architecture; consider GCP Cloud Run for API                      |
| MAU > 1M                        | Move to GKE/EKS with Helm charts; the `infrastructure/k8s/` scaffold becomes real |

## Observability

### Logs

- pino → stdout in containers.
- Railway log forwarder → BetterStack Logs.
- Vercel logs → BetterStack via Vercel Log Drains.
- Retention: 30 days (BetterStack default), aggregations exported nightly to S3 for 1-year archive.

### Errors

- Sentry for API (`@sentry/node`), mobile (`@sentry/react-native`), web (`@sentry/nextjs`).
- Source maps uploaded in CI.
- PII scrubbing on by default; we configure additional scrubbers for `phone`, `email`.

### Metrics

- Fastify exposes Prometheus `/metrics` (admin auth-gated; only Grafana Cloud IPs scrape).
- Mobile: Posthog for product metrics.
- BetterStack for uptime synthetic checks every 30s on `/health` and the marketing page.

### Tracing

- OpenTelemetry SDK in API + AI worker.
- Exporter to Honeycomb (free tier sufficient at MVP).
- Trace context (`traceparent`) propagated to AI worker over HTTP.

### Dashboards

Grafana Cloud dashboards (folder "voyago"):

- **Overview**: API RPS, p50/p95/p99 latency, error rate, queue depths, active subs.
- **AI Pipeline**: extractions/min, success rate, p95 duration, cost/day, top failure reasons.
- **Revenue**: GMV/day per partner, conversion rate, top trips by GMV, refunds.
- **Health**: DB CPU, Redis memory, Sentry issue count, push delivery rate.

### Alerting (BetterStack + Sentry → SMS + push to founder's phone)

| Severity    | Trigger                                         | Response         |
| ----------- | ----------------------------------------------- | ---------------- |
| P1 (page)   | API down >2min, DB unreachable, Sentry P1 issue | wake founder     |
| P2 (notify) | DLQ depth >10, latency p99 >2s, error rate >2%  | next-morning fix |
| P3 (digest) | Anthropic cost spike, queue lag >5min           | weekly review    |

## Backups & DR

- **Supabase**: daily automated backups, 7-day rolling included.
- **Weekly logical dump** to Voyago-owned S3 bucket via Railway cron (`pg_dump --format=custom`). Retention 90 days.
- **Quarterly DR drill**: spin up a fresh Supabase project, restore latest dump, point staging API at it, run full smoke. Documented in `runbooks/dr-restore.md`.
- **Object storage**: Supabase Storage replicated by Supabase. Cross-region copy v2.
- **Configuration**: `app_config` table is part of the DB → covered by backups.

### RTO / RPO targets

- RTO: 4 hours (founder available + scripted).
- RPO: 24 hours (daily backup) — acceptable at MVP scale; tighten to 1 hour with WAL streaming when revenue justifies.

## On-call (one person at MVP)

- **Primary**: founder.
- **Hours**: 24/7 P1 paging via BetterStack → SMS + phone call.
- **Acknowledgment SLA**: 15 minutes for P1.
- **Resolution SLA**: 4 hours target for P1.
- **Maintenance window**: Tuesdays 2am IST if needed; mostly we don't need them (online migrations).

After hire #2 (DevOps or full-stack), set up a 1-week-on / 1-week-off rotation.

## Runbooks (in `runbooks/`)

These exist as living docs; each is a numbered scenario with steps and verification.

1. **`api-down.md`** — API not responding to /health. Steps: check Railway dashboard → check DB → check Redis → roll back to last deploy → page founder.
2. **`db-cpu-high.md`** — Postgres CPU > 70%. Find slow queries via `pg_stat_statements`, add index or kill query.
3. **`anthropic-quota-hit.md`** — extraction queue building. Throttle, switch model temporarily to Haiku for non-critical, alert paid users about delay.
4. **`payment-webhook-failed.md`** — Razorpay or partner webhook failing. Replay from dashboard; verify HMAC; check ledger consistency.
5. **`leaked-secret.md`** — secret in commit history. Rotate immediately, revoke from provider, force-push redacted history (sparingly), audit access logs.
6. **`dpdp-data-request.md`** — user requests data export or deletion under DPDP. See `10_LEGAL_COMPLIANCE.md`; runbook covers the operational steps.
7. **`dr-restore.md`** — disaster recovery drill or real recovery. Step-by-step.
8. **`mobile-rollback.md`** — bad EAS Update pushed. `eas update --channel production --branch revert-X` to point at prior bundle.
9. **`high-bullmq-dlq.md`** — DLQ depth alert. Inspect failures, decide drop vs replay, document.

## Cost ceiling & budget alarms

We set hard alarms (BetterStack + provider-native budgets) at:

| Provider         | Soft ceiling/mo              | Hard ceiling/mo (alert)                                                |
| ---------------- | ---------------------------- | ---------------------------------------------------------------------- |
| Supabase         | $25 (free Pro Plan)          | $50                                                                    |
| Railway          | $30                          | $80                                                                    |
| Upstash          | $10                          | $30                                                                    |
| Vercel           | $20                          | $50                                                                    |
| Anthropic        | $200                         | $500 (kill switch — tier free users to Haiku, then disable extraction) |
| Google Maps      | $50                          | $150                                                                   |
| Mapbox           | $30                          | $100                                                                   |
| Twilio (OTP)     | $20                          | $80 (rotate to lower-cost provider if hit)                             |
| Resend           | $0 (free tier covers 3K/day) | $20                                                                    |
| Sentry           | $0 (free)                    | $26 (Team plan)                                                        |
| BetterStack      | $0 (free)                    | $20                                                                    |
| Posthog          | $0 (free 1M events)          | $20                                                                    |
| **Total target** | **~$385/mo**                 | **~$1,180/mo**                                                         |

Founder reviews actual vs budget every Monday morning. If any line exceeds soft ceiling 2 weeks running, we open a cost-reduction ticket.

## Anthropic cost controls (special attention)

Most variable cost. We enforce:

- **Per-extraction cap**: $0.20 max via `AI_MAX_COST_USD_PER_EXTRACTION`. Worker aborts if exceeded.
- **Per-day cap**: $50/day default, configurable per env. When hit, queue is throttled and admin is paged.
- **Model selection**: free users get Haiku, paid get Sonnet. Both can be downgraded under load.
- **Caching**: input-hash dedup catches duplicate reels (popular Goa reels are seen often).
- **Prompt versioning**: see `09_AI_PROMPTS.md`. We compare cost per outcome across prompt versions.

## Security operations

- Quarterly: review Supabase RLS policies vs schema, ensure no orphan tables.
- Quarterly: rotate JWT_SECRET (forces refresh; users sign in again — staged rollout).
- Monthly: review GitHub Actions logs for unexpected secret access.
- Annually: independent security review (~₹1.5L for a small audit).
- Penetration test before any major fundraise.

### `npm audit` and `pip-audit`

Run weekly via scheduled `dependabot.yml` and a `pip-audit` workflow. Critical CVEs auto-create issues.

## Compliance hooks

- DPDP Act compliance: see `10_LEGAL_COMPLIANCE.md`. The operational mechanism is the "delete my account" cron job that processes pending deletions after the 30-day grace.
- App Store / Play Store privacy nutrition labels: kept up to date on every store submission. Source of truth: `docs/10_LEGAL_COMPLIANCE.md`.

## Smoke tests (`pnpm smoke:staging`)

```ts
// scripts/smoke.ts (calls staging APIs with a synthetic test account)
1. /health                                              → 200
2. /v1/auth/otp/request (test number)                   → 200
3. /v1/auth/otp/verify  (deterministic test code)       → 200 + tokens
4. /v1/me                                               → 200, plan=free
5. POST /v1/trips                                       → 201
6. POST /v1/trips/:id/media (test reel URL)             → 202
7. wait 60s, GET /v1/trips/:id                          → state ∈ {processing,ready}
8. wait 90s if processing, ensure state=ready           → 200, items.length > 0
9. /v1/trips/:id/stays                                  → 200, length > 0
10. cleanup: DELETE the test trip                       → 204
```

Failure of any step blocks the deploy.

## Rollback strategy

- API/Worker: redeploy previous Railway image (one click). Avg rollback time 90s.
- Web: Vercel "Promote previous deployment" (instant).
- Mobile: EAS Update revert (~2 minutes for users to get next bundle).
- DB: irreversible migrations have a planned forward-fix (write a new migration). Reversible migrations can be reverted via a separate migration file.

We never auto-rollback. A human reads the alert and decides.

## Performance budgets

| Metric                                 | Target                         |
| -------------------------------------- | ------------------------------ |
| Mobile cold start to interactive (TTI) | < 2.5s on iPhone 12            |
| Trips list (cached)                    | < 350ms                        |
| Trip detail (cached)                   | < 600ms                        |
| Trip generation p95                    | < 90s                          |
| API p95 latency                        | < 500ms (excluding generation) |
| API p99 latency                        | < 1.5s                         |
| Web LCP                                | < 2.5s                         |
| Web CLS                                | < 0.05                         |
| Push delivery latency                  | < 10s p95                      |

When we exceed a budget, it becomes a P2 ticket immediately.

## Release checklist (per public release)

- [ ] All phase manual checklists ticked.
- [ ] CI green on `main`.
- [ ] Smoke tests pass on staging.
- [ ] Mobile EAS preview build tested on real iOS + Android devices.
- [ ] Sentry on staging shows no new error patterns.
- [ ] LLM cost on staging within bounds.
- [ ] DPDP compliance unchanged or improved.
- [ ] Release notes drafted (auto-generated from Conventional Commits + manual review).
- [ ] App Store + Play Store metadata updated if user-visible.
- [ ] `deploy-prod` workflow approved + run.
- [ ] Mobile production build submitted.
- [ ] Sentry release tag created.
- [ ] Posthog feature flag review.
- [ ] Founder sanity-check: open the app, run F1 (first trip flow).

## Runbook

### DLQ Depth Alert

When a BetterStack alert fires for DLQ depth > 10:

1. Identify the queue: check api logs for `DLQ depth exceeded threshold`
2. Inspect failed jobs: `redis-cli LRANGE bull:<queue-name>:failed 0 10`
3. Retry or discard: use BullMQ Board or `LMOVE` to requeue
4. Root cause: look at the `failedReason` field in the job data

### Circuit Breaker Open Alert

When a circuit opens (log: `OPEN — calls will fail fast`):

1. The external service is unhealthy — check partner status page
2. Users will receive graceful degraded responses (not 500s)
3. Breaker auto-resets after 30s (half-open probe)
4. Manually force-close only if you've confirmed the service is healthy

### Backup Restore (Supabase)

1. Supabase Dashboard → Project → Backups
2. Select previous day's backup
3. Point-in-time restore to staging first
4. Verify migration version matches production
5. If verified, restore to production in a maintenance window
6. Expected RTO: < 30 minutes for last-day restore
