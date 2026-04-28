# 10 — Voyago Legal & Compliance

> Hard constraints, not suggestions. The rules in this file override product convenience. When in doubt, talk to a lawyer before shipping. This is a working operations doc — not legal advice.

## Jurisdiction

Voyago Pvt. Ltd. (to be incorporated) is an Indian company headquartered in [city, to be set]. Primary user data residency: India. Primary operating regulator regime: India's Digital Personal Data Protection Act, 2023 (DPDP).

Secondary jurisdictions when global expansion happens: GDPR (EU), CCPA/CPRA (California), and APP (Australia). The data architecture is built so meeting these is incremental, not foundational.

## DPDP Act — what we must do

The DPDP Act applies because we process personal data of users in India. The product is built so compliance is the default.

### Core obligations and how Voyago meets them

1. **Lawful purpose & consent** — Every data field is collected for a stated, lawful purpose. Consent is captured at signup with clear language; granular consent for marketing.
2. **Notice** — Plain-language notice at signup linking to the privacy policy. Notice is also surfaced in the app's Settings → Privacy panel.
3. **Purpose limitation** — A person's email is for auth + transactional comms, not for marketing unless they opt in.
4. **Data minimization** — We collect phone OR email at signup, not both. Only one is required.
5. **Accuracy** — Users can update profile data themselves any time; we have no third-party "data brokers" feeding us.
6. **Storage limitation** — Account-deletion grace period is 30 days, after which data is hard-deleted. Soft-delete is a safety net, not retention.
7. **Security safeguards** — Detailed in `03_ARCHITECTURE.md`. RLS + encryption + minimal access + audit log.
8. **Personal data breach notification** — On breach, we notify the Data Protection Board of India and affected users without delay. Internal SLA: notification preparation within 12 hours of confirmed breach.
9. **Children's data** — Our terms set minimum age at 18. We do not knowingly process minors' data; if reported, we delete on receipt.
10. **Cross-border transfer** — Data stays in India by default. International users (V2) may have data routed via region-appropriate Supabase projects.

### Data Principal rights — implementation

| Right (DPDP) | Voyago feature |
|---|---|
| Right to access | "Download my data" → Settings → Privacy → Export. Returns ZIP within 7 days (auto-generated immediately when feasible). |
| Right to correction & erasure | Profile editing in app; account deletion flow with 30-day grace |
| Right to grievance redressal | "Contact privacy" link emails `privacy@voyago.app`. We acknowledge within 72h, resolve within 30 days. |
| Right to nominate | Form in Settings → Privacy → "Nominate" lets a user nominate someone in case of incapacity. |

### Data Protection Officer (DPO)

- Founder is the DPO at MVP scale. Email: `dpo@voyago.app`.
- DPO contact published in privacy policy.
- Role transfers to a dedicated person at Series Seed.

## Data inventory

Single source of truth for what data we hold, why, where, and how long.

| Data | Tables | Purpose | Lawful basis | Retention |
|---|---|---|---|---|
| Phone number | users, otp_attempts | Auth | Consent | Until account deletion + 30d grace; then hard-deleted |
| Email | users, otp_attempts | Auth, comms | Consent | Same as phone |
| Display name, avatar | user_profiles | Personalization, social | Consent | Same |
| Trip data (titles, dates, items) | trips, trip_items, trip_days | Service delivery | Contract | Until deletion; user can delete trip-by-trip |
| Reels added (URL, thumbnail) | media_assets | Service delivery | Contract | Same |
| Extracted candidates | ai_extractions | Service delivery | Contract; cache shared cross-user is not user-PII | Cached up to 90 days |
| Personalization signals | user_place_signals, personalization_profiles | Personalization | Consent (vibe quiz), legitimate interest (signals derived from in-app actions) | Account life |
| Affiliate events (clicks, conversions) | affiliate_events | Revenue, accounting | Contract; legal obligation (accounting retention) | 7 years (Companies Act + GST) |
| Notifications | notifications, notification_preferences | Service delivery, marketing (opt-in) | Consent | 90 days for inbox; sent log 1 year |
| Sessions / device | user_sessions | Security | Legitimate interest | Hard-deleted on revoke + 30d |
| Audit log | audit_log | Security, fraud | Legal obligation | 1 year online, 6 years cold archive |
| Logs (pino) | external (BetterStack) | Operations | Legitimate interest | 30 days; aggregated 1 year |
| Sentry crash reports | external (Sentry) | Bug fixing | Legitimate interest | 90 days |
| Analytics (Posthog) | external | Product | Consent (with opt-out in Settings → Privacy) | 1 year |

PII retention map is reviewed quarterly. Anything beyond purpose is deleted.

## Account deletion flow

Phase 13 ships this end-to-end. The flow:

1. User taps "Delete account" → re-auth via OTP.
2. Confirmation screen: "Account scheduled for deletion on {today + 30 days}. Sign in any time before then to cancel."
3. Server marks `users.status='deleted'` and `users.deleted_at=now()`. User is signed out everywhere.
4. Login during 30-day grace → cancellation prompt: "Your account is scheduled for deletion. Cancel?".
5. Daily cron `account-deletion-finalizer` finds users with `deleted_at < now() - 30 days`:
   - Hard-delete from: `users`, `user_profiles`, `user_sessions`, `personalization_profiles`, `notifications`, `notification_preferences`, `user_place_signals`, `idempotency_keys`, `otp_attempts`.
   - Anonymize in: `affiliate_events.user_id → NULL`, `audit_log.actor_user_id → NULL` (preserves referential integrity for accounting/security).
   - Hard-delete: `trips`, `trip_days`, `trip_items`, `trip_collaborators`, `trip_shares`, `media_assets`, `ai_extractions` linked to that user's trips.
   - Remove from external: Posthog (their delete API), Sentry (their delete API), Supabase Auth (`auth.users`), Stripe/Razorpay customer records.
6. Confirmation email if email is on file (best-effort).
7. Audit log entry of deletion completion (no PII).

Runbook: `runbooks/dpdp-data-request.md`.

## Data export

User-triggered export bundles:
- Profile JSON.
- All trips with days + items as JSON + a human-readable PDF.
- All media URLs added.
- All notifications received.
- Personalization vibe + signal summary.
- Affiliate clicks + bookings (high-level summary, no PII of partners).

Exports generated server-side, uploaded to Supabase Storage as a signed URL valid 7 days, link sent to email. Implementation: `services/auth/src/data-export.ts` + a queue job. Phase 13 deliverable.

## Instagram / YouTube ToS — what we will and won't do

This is the most existential compliance area. We constrain the product to comply.

### What we WILL do
- Accept user-pasted public URLs and use Instagram's official **oEmbed Read API** (Facebook Graph) to fetch metadata for posts the user is authorized to view.
- Use **YouTube Data API v3** (with API key + quotas) for public Shorts and videos.
- Use the **Instagram share-sheet** intent on iOS/Android: when a user shares from Instagram into Voyago, we receive the URL just like any third-party app.
- Honor `robots.txt`-equivalent directives and rate limits.
- Cache only metadata we need (title, thumbnail URL, caption, author handle), not the underlying content beyond what's already public on the platform.

### What we WILL NOT do
- We will not scrape Instagram or YouTube without using their official APIs.
- We will not store reel video bytes on our servers beyond transient processing (frame extraction, OCR — deleted within 24h).
- We will not log into Instagram or YouTube on a user's behalf.
- We will not retain a user's full saved-collection contents beyond what they actively add to a trip.
- We will not redistribute reel content publicly. Trip share pages show our derived itinerary, not embedded reels.

### Risk levels
- **Instagram oEmbed access**: Meta increasingly restricts oEmbed to verified business pages. We may need to switch to "user pastes URL → we read public metadata via the platform's officially supported endpoints, falling back to user-supplied paste-text when the API is unavailable." This is acceptable; it just degrades the auto-fetched metadata, not the core product.
- **YouTube quotas**: 10K units/day default per project. Each video metadata fetch is ~1 unit; we can scale on quota for free or apply for higher limits as we grow.
- **Captions extraction from IG**: not all IG posts have captions; we OCR + caption-parse only what's user-pasted.

### Tracking compliance
Compliance status of each platform tracked in `docs/legal/platform-compliance.md` (created in Phase 4) with monthly review.

## Affiliate disclosure (FTC + DPDP-style transparency)

We disclose affiliate relationships clearly and consistently.

- **Per-stay disclosure**: above the booking CTA on S9: *"We may earn a commission. No extra cost to you."*
- **Per-search-results disclosure** on S8 list: small inline note + an info icon → modal with full text.
- **Privacy policy section**: dedicated "How we make money" section.
- **App Store privacy nutrition label**: "Used for tracking" set correctly per partner if we use cross-domain attribution; otherwise off.

Indian advertising standards (ASCI 2023 guidelines for influencer marketing) apply when we run paid creator campaigns. Every paid creator post must include `#ad` or equivalent.

## App Store / Play Store policies — recurring touchpoints

- **In-App Purchases**: subscriptions to Voyago+ MUST be sold through Apple/Google IAP on iOS/Android. We can offer Razorpay only on web (and not push users to web from inside the app — Apple's anti-steering rules).
- **Data collection disclosures**: maintained in App Store Connect + Play Console privacy form. Any change in data collection requires updates.
- **External links**: linking out to a partner OTA for booking is allowed (we are not selling our own digital goods on web). We disclose the external destination.
- **Reels usage**: we describe in our store listing that we use user-supplied URLs and respect platform terms. We never use Apple's content rights policy as a trapdoor.

## Indian regulations beyond DPDP

- **GST**: registered above ₹20L turnover; will apply IGST on B2B affiliate revenues from non-India partners.
- **TDS** (Income Tax): applicable on certain payments; consult CA at incorporation.
- **Information Technology Act, 2000**: standard intermediary provisions apply. Section 79 safe harbor maintained by content takedown procedure.
- **Consumer Protection (E-Commerce) Rules, 2020**: as we link to partner OTAs (and are not the seller), most apply to the partners. We disclose the partner clearly.
- **RBI guidelines on payments**: subscription via Razorpay/Apple/Google handles auto-debit mandates correctly. We don't store card data ourselves.

## International readiness (V2)

- **GDPR (EU)**: needs a data processing agreement with Supabase (have it via their DPA), DPIA for high-risk processing (we don't currently do any), DPO contact, ability to handle DSARs (data subject access requests) globally.
- **CCPA/CPRA (California)**: "Do Not Sell or Share" link, opt-out for sharing data with affiliates if we ever switch from contextual to behavioral data sharing (we don't).
- **AU APP**: largely satisfied by GDPR-style setup.
- **PCI DSS**: not in scope; we don't touch raw card data (Razorpay/Stripe/IAP do).

V2 cutover will create regional Supabase projects (e.g., EU), and routing will pin user data to its origin region.

## Content & UGC moderation

We allow:
- User-named trip titles, free-text notes on items, comments in collab.

We do not allow:
- Hate speech, harassment, illegal content, sexual content, copyrighted material posted by users.

Mechanism:
- "Report" link on every shared trip page and every collab message.
- Reports go to `safety@voyago.app` — founder reviews.
- For shared public trips: removed within 24h on confirmed violation.
- Repeat offenders banned per Terms.

## Trademarks & brand

- "Voyago" wordmark — file trademark in India (Class 9 + 39 + 41) at incorporation.
- Logo + tagline filed alongside.
- Defensive filings in selected markets (US, EU, Singapore) at Series Seed.
- Domain portfolio: `voyago.app` (primary), `voyago.in` (defensive), `getvoyago.com` (backup).
- Public copy must not infringe trademarks of partners (e.g., never use "Booking.com" outside permitted partner pages).

## Open-source & licensing

- All shipped binaries respect their licenses. Inventory in `LICENSES.md` generated in CI.
- We don't ship GPL-licensed code linked into our binaries (LGPL is OK if dynamically linked).
- Honest attribution in About screen for major OSS dependencies.

## Privacy policy structure

Drafted at `docs/legal/privacy-policy.md`, published at `voyago.app/privacy`. Sections:

1. Who we are (legal entity, address, DPO contact).
2. What data we collect and why (table).
3. How we use it.
4. Your rights and how to exercise them.
5. Sharing with third parties (named: Supabase, Anthropic, Twilio, Resend, Razorpay/Stripe, Sentry, Posthog, BetterStack, Vercel, Railway, Mapbox, Google Places, partner OTAs).
6. Data retention.
7. International transfers.
8. Cookies / tracking technologies.
9. Children.
10. Changes to this policy.
11. Contact.

Reviewed by an Indian privacy lawyer before launch (~₹40-80K for a junior associate's review at a reputable firm).

## Terms of Service structure

Drafted at `docs/legal/terms.md`, published at `voyago.app/terms`. Key sections:

- Eligibility (18+, India primary).
- Account responsibility.
- Acceptable use.
- Subscriptions, billing, cancellation, refunds (no refunds beyond statutory; full clarity on auto-renew).
- IP ownership (we own Voyago; users own their content; license to us to host).
- Affiliate program (creators) terms by reference.
- Disclaimers + warranty exclusions.
- Limitation of liability (capped at fees paid in last 12 months).
- Governing law: India; jurisdiction: home city courts.
- Class action / arbitration: arbitration in India per Arbitration Act, 2016.
- Modification of terms with notice.

## Compliance review cadence

- **Monthly**: founder reviews `audit_log` for unusual access patterns; reviews retention compliance (any rows past their TTL?).
- **Quarterly**: full DPIA-lite (data protection impact assessment) — re-walk the data inventory, RLS policies, third-party processors.
- **Semi-annually**: privacy policy and ToS sanity check; legal review if substantive changes.
- **Annually**: external security review.

## Incident response

If a personal data breach is suspected:

1. Founder is the incident commander. Pages own phone via BetterStack.
2. Within 1h: assess scope. If confirmed, freeze the affected systems if active.
3. Within 6h: write the notification to Data Protection Board (DPDP requirement: "without delay") with what's known.
4. Within 12h: notify affected users via email + push, with what happened, what we're doing, and what they should do.
5. Within 72h: full incident report; remediation plan; post-mortem.

Runbook: `runbooks/leaked-secret.md` (covers a sub-case); a broader `runbooks/data-breach.md` is added in Phase 13.

## Things that often trip startups — and our position on each

| Area | Position |
|---|---|
| Marketing emails to users | Opt-in only; double opt-in for India; clear unsubscribe. |
| Newsletter scrapers (LinkedIn, Twitter export) | We don't scrape them. Period. |
| Data sharing with investors during DD | Aggregated, anonymized only. Never per-user PII. |
| Employee access to user data | Need-to-know, audit-logged, MFA required. Founder + DPO only at MVP. |
| Vendor breach | Contractually require notification within 24h; have a plan to switch. |
| Children using the app | Underage detection: if reported or evident, suspend + delete + email parent if known. |
| Removed user's reels still cached | Honor delete request: hard-delete cached extractions in next nightly job. |
| Affiliate partner ceases to honor a booking | Surface partner-issued message; never absorb partner liability. |

## Tax & finance hooks tied to compliance

- **Affiliate revenue accounting**: every conversion → ledger row → monthly reconciliation against partner statements. Material variances investigated.
- **GST on subscriptions** (India): yearly subs include GST; invoice generation automated post-payment.
- **Foreign exchange (FEMA)**: international affiliate revenue handled per RBI; CA-monitored from day 1.
- **Books**: Zoho Books / Tally setup before first revenue.

## What this doc cannot replace

- A licensed lawyer's opinion before any major release.
- A DPDP-aware audit before scaling beyond 100K users.
- An accountant's setup of GST + corporate compliance.

These costs are budgeted in `01_BUSINESS_PLAN.md` under "operational overhead — legal/finance".
