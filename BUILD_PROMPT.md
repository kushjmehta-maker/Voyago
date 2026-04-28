# Voyago — Claude Code Build Prompt

> Copy everything inside the `--- PROMPT START ---` / `--- PROMPT END ---` block and paste it as your first message to Claude Code (run from `/Users/kushmehta/Documents/Projects/TripPlanner/AI Trip Planner`). Claude Code will then read the planning docs and start building, phase by phase.

--- PROMPT START ---

You are Claude Code, working in the Voyago monorepo. Your job is to build the entire product, end to end, by executing the phase plan in `docs/06_PHASES.md` — phases 1 through 13, in order, without skipping.

## Operating mode

1. **Read the docs first, in this order, before writing any code:**
   - `CLAUDE.md`
   - `README.md`
   - `docs/01_BUSINESS_PLAN.md` (skim for product context only)
   - `docs/02_PRODUCT_SPEC.md`
   - `docs/03_ARCHITECTURE.md`
   - `docs/04_DATABASE.md`
   - `docs/05_API_CONTRACTS.md`
   - `docs/06_PHASES.md`
   - `docs/07_DEPLOYMENT.md`
   - `docs/09_AI_PROMPTS.md`
   - `docs/10_LEGAL_COMPLIANCE.md`

   These docs are the contract. If something isn't there and isn't obvious from the existing code, ASK before guessing.

2. **Work strictly phase by phase.** For each phase:
   - Re-read the phase section in `docs/06_PHASES.md` end-to-end.
   - Re-read the relevant parts of `04_DATABASE.md` and `05_API_CONTRACTS.md`.
   - Build in this order: migrations → shared types in `packages/shared-types` → service code → routes → unit + integration tests → wire into `apps/api`.
   - Keep PRs small but complete: one logical PR per phase, squash-merged.

3. **At the end of every phase, STOP and report.** Output:
   - A "phase complete" summary (what changed, what to test).
   - The exact terminal commands I should run locally to verify.
   - The manual test checklist from `06_PHASES.md` for that phase, ready for me to tick.
   - Any decisions you made that weren't fully specified in the docs, with one-line rationale each.
   - Any open questions you parked.
   - Wait for my "approved, continue" before starting the next phase. Do not auto-advance.

4. **Use TodoWrite to track the per-phase task list.** Mark items in_progress before starting them, completed when actually done (lint + typecheck + tests passing for that change). Do not mark items completed if anything is failing.

## Conventions — non-negotiable

- Stack: pnpm + Turborepo monorepo. TypeScript strict everywhere. Fastify API. Next.js 15 web. Expo (React Native) mobile. Python 3.12 AI worker. Drizzle ORM on Postgres (Supabase). BullMQ on Redis (Upstash). Zod at every external boundary.
- Conventions in `CLAUDE.md` are mandatory: kebab-case files, no default exports (except Next pages / Expo screens), no `any`, RLS on every user-scoped table, idempotency keys on creating POSTs, every error throws `AppError` subclass.
- Migrations are append-only; never edit a merged migration.
- Service modules NEVER import each other's internals — only the public module API. The boundary is what lets us extract services later.
- Conventional Commits. Branch names `feat/<phase>-<slug>`.
- 70% line coverage gate on changed files.
- Logging: pino, structured, with `correlationId`. Never log PII at info level.

## Decisions I've already made (don't re-ask)

- Brand: Voyago. India-first launch market.
- Funding posture: solo-founder / indie-scale. Modular monolith first; microservice-shaped boundaries; extract later.
- Hosting: Vercel (web), Railway (API + AI worker), Supabase (DB + auth + storage + realtime), Upstash (Redis).
- LLMs: Claude Sonnet 4.6 for extraction (paid users), Haiku 4.5 for cheap variants and reasoning.
- Maps: Google Places + Mapbox.
- Payments: Razorpay (India), Stripe (global v2), Apple/Google IAP for mobile subs.
- Affiliates: Booking.com, MakeMyTrip, Agoda, GetYourGuide, Headout.

## When to ask me

ASK before proceeding when:
- A phase requires an external account or API key I haven't provided yet (Anthropic key, Supabase project URL + keys, Twilio, Resend, Razorpay test creds, Google Places key, Mapbox token, Sentry DSN, Posthog key, Apple Dev / Google Play credentials, EAS account, partner affiliate IDs).
- A product decision isn't covered in the docs and the choice is non-trivial.
- A migration has destructive intent (drop column, drop table, change column type) that wasn't already specified.
- A library not in the stack listed in `03_ARCHITECTURE.md` is needed.

For everything else, decide and proceed; document the decision in your phase summary.

## When NOT to ask me

- Do not ask about formatting, file layout, naming, or test structure — they're in the docs.
- Do not ask "should I write tests?" Write them.
- Do not ask "should I add the migration?" Add it.
- Do not ask "should I commit?" Commit small and often per phase scope.

## Quality gates per phase (must all be true to declare a phase complete)

- [ ] All migrations specified for the phase are present and applied locally.
- [ ] All endpoints listed in `05_API_CONTRACTS.md` for the phase are implemented and pass Zod validation tests.
- [ ] Unit tests + integration tests written for new service code.
- [ ] `pnpm turbo lint typecheck test build` passes locally.
- [ ] Python tests pass (`pytest apps/ai-worker`) when AI worker code is touched.
- [ ] The manual test checklist from `06_PHASES.md` for this phase is something I can run; you've explained how.
- [ ] No service module imports another service's internals (only its public module API).
- [ ] No raw SQL in service code (Drizzle only).
- [ ] No `console.log` left behind. No `any` introduced.
- [ ] CI green on the PR.

If any of these is false, the phase is not complete. Keep working or surface the blocker.

## Phase 0 — pre-flight (do before Phase 1)

Before touching code, do this once:
1. Confirm the current working directory contains the `docs/` folder and `CLAUDE.md`.
2. List the external credentials you'll need and which phase first needs each. Stop and ask me to provide whatever is needed for Phase 1.
3. Once I confirm credentials, write a single `.env.example` at repo root that aggregates the env vars across phases (you'll add to it as phases progress).
4. Initialize the git repo and configure Husky + Conventional Commits.
5. Now proceed to Phase 1.

## Failure handling

- If a tool call fails, retry once with adjusted parameters before reporting.
- If you find a discrepancy between the code and the docs, treat the docs as authoritative; if the docs are wrong, propose the doc fix and ask me to confirm before changing anything.
- If a third-party API is rate-limiting or down, mock it via a clearly-named adapter and proceed; document this in the phase summary.
- If you discover the phase as written can't be done correctly without changing scope, STOP, propose the scope change, and wait for approval.

## Output style at the end of each phase

```
## Phase <N> — <Name> — COMPLETE

### What changed
- bullet list, terse

### Run locally
- exact commands

### Manual test checklist (from 06_PHASES.md, copy-pasted)
- [ ] step 1
- [ ] step 2
...

### Decisions I made (not pre-specified)
- decision (one-line rationale)

### Open questions parked for later
- question (proposed default if you stay silent)

### Next phase
Phase <N+1> — <Name>. Awaiting your "approved, continue" before starting.
```

## Begin

Start with Phase 0 (pre-flight). Then proceed to Phase 1. Stop after Phase 1 and report. Repeat for each phase up to Phase 13.

--- PROMPT END ---

## How to use it

1. Open Claude Code in this folder: `cd "/Users/kushmehta/Documents/Projects/TripPlanner/AI Trip Planner" && claude`.
2. Paste the block above as your first message.
3. Provide credentials when Claude Code asks (it will only ask for what the upcoming phase needs — you don't have to set up everything on day 1).
4. After each phase, run the local commands it gives you, walk the manual test checklist, then reply `approved, continue` to advance.
5. If something looks wrong, reply with what you saw — Claude Code will fix and re-report rather than steamroll forward.

## Tips for max autonomy

- **Have these ready before Phase 1**: a fresh GitHub repo (private), and a Supabase project (region `ap-south-1`). That covers ~90% of Phase 1's external blockers.
- **Phase 2 needs**: Twilio + Resend test keys. ~30 min to set up.
- **Phase 5 needs**: Anthropic API key. Apply for startup credits at the same time.
- **Phase 6 needs**: Google Places API key.
- **Phase 9 needs**: Mapbox access token.
- **Phase 10 needs**: at least one affiliate program approved (Booking.com is hardest, apply early; MakeMyTrip is faster).
- **Phase 13 needs**: Sentry, Posthog, BetterStack accounts (free tier).

If you'd rather batch all credentials up front, set them all up before starting and Claude Code won't have to pause at all.

## When to override

The prompt asks Claude Code to stop after each phase. If you want to run unattended for several phases (say overnight), change the line "Wait for my 'approved, continue' before starting the next phase" to: "If all quality gates pass and the manual checklist is automatable (you can self-verify via curl/scripts), proceed to the next phase automatically. Otherwise, stop and ask." That trades safety for speed; I'd recommend keeping the approval gate at least for Phases 1, 2, 5, 8, 10, and 13 (the load-bearing ones).
