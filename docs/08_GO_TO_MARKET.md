# 08 — Voyago Go-To-Market

> Pre-launch waitlist → launch → growth loops → partnerships. India-first. Built for solo-founder leverage with Claude Code and a small marketing budget.

## Positioning

**Tagline**: *Reels in. Trips out.*

**One-line pitch**: Voyago turns the travel reels you've already saved into a full itinerary in 60 seconds — with stays, routes, and friends.

**For**: Indian Gen-Z and millennial travelers (22-35) who plan 2-7 day trips around saved Instagram and YouTube reels.

**Against**:
- Spreadsheets, Notes, and group chats (current default).
- Wanderlog (no reel ingestion, weak India catalog).
- Generic AI chatbots (no booking, no collab, no persistence).

**Why now**: reels are the dominant inspiration channel; LLM costs finally allow per-reel processing under ₹10; India travel tooling is wide open.

## Brand voice

- Warm, knowing friend who's done 100 trips.
- Direct, low-key witty, never corporate.
- Show the work, don't perform it ("Found 14 places · Building routes" beats "Our advanced AI is processing…").
- Indian reference points where natural ("This is the Maggi point," not "trail snack stop").

## Visual identity (in 30 seconds)

- Wordmark: lowercase "voyago" in geometric sans.
- Palette: deep teal `#0E5C5C` + warm coral `#FF6B5B` + sand `#FAF6F1`.
- Photography: real reel thumbnails over stock images. India-shot when possible.
- Motion: small, deliberate (0.2s eases). No bouncing card stacks.

## The funnel we optimize for

```
Awareness   →  Site visit  →  Waitlist join  →  App install  →  First trip generated  →  Booking click  →  Subscription
   (organic+paid+influencer)    (~25%)        (~80%, pre-launch only)  (~70%)    (~92%)              (~40%)             (~4%)
```

We optimize from right to left in priority order. **First trip generated** is the moment of truth — if a user gets here and sees a credible plan, everything else compounds.

## Pre-launch (months 0-3)

### Goals
- 5,000 waitlist emails.
- 30 creator/influencer LOIs.
- A landing page that converts at 25%+ from organic.
- Soft beta with 50-100 friends/family by month 2.

### Landing page (`voyago.app`)
Sections, top to bottom:
1. **Hero**: tagline + waitlist email + iPhone mock animating reel-paste → itinerary.
2. **The problem** (3 panels): "You save reels. Then you forget them."
3. **The product** (3-step explainer with looping mp4s).
4. **Sample itinerary** (real Goa example, scrollable).
5. **Pricing teaser** ("Free forever for 3 trips. ₹2,499/yr for unlimited.").
6. **Creator program teaser** (CTA to apply).
7. **FAQ** (8 questions, see below).
8. **Footer**: privacy, terms, instagram, twitter, careers.

### FAQ (the 8 we always answer)
1. How does it work?
2. What if my reel is private?
3. Do I have to upload my saves?
4. Will you spam me? (No — opt-in marketing only.)
5. Is this free? Will it stay free?
6. What if AI gets it wrong?
7. How are bookings handled? Do I pay extra?
8. When will it be available outside India?

### Waitlist mechanics
- Single field (email). No password. Welcome email with a "skip the line" mechanic: refer 3 friends, jump 500 places.
- Tag waitlist signups in Posthog; segment by referrer source.
- Every Friday: a beautiful waitlist update email — sneak peek of one feature, one piece of social proof, one "we're hiring" line.

### Soft beta (month 2-3)
- Open to ~100 friends, family, college networks via personal invites.
- Daily founder review of Posthog session recordings + Sentry issues.
- Weekly Friday "What we shipped" Loom to beta users.
- Optimize for: time-to-first-itinerary, comments on Slack/Discord beta channel, qualitative themes.

### Creator program LOIs (target: 30)
A creator gets:
- A custom landing page `voyago.app/c/<handle>` with their reels pre-loaded.
- 30% revenue share on subscription conversions referred.
- 20% of affiliate revenue from trips generated via their landing page.
- Priority access to features.

We target Tier-2 creators (50K-300K followers) — they care more, convert better, and are reachable. We don't try to land Tier-1 names until we have leverage.

## Launch (month 3-4)

### Day 0: public launch
- App in TestFlight + Play Internal Track for 2 weeks before, hardening.
- Submit to App Store + Play Store; reviews can take 5-7 days.
- Day 0 is App Store featured app submission day (we apply 6 weeks before).

### Launch channels (in order of payoff)
1. **Instagram (founder + Voyago account)**: launch carousel + reel of "watch me plan Goa in 60s". Use 5 partner creators to share same day.
2. **Product Hunt** (week 2 — once we have early reviews).
3. **r/IndiaTravel**, **r/digitalnomad**, **r/travel** (Reddit) with disclosure: founder thread, value-first, no spam.
4. **WhatsApp**: founder sends 100 personalized notes to people in network (yes, manual; yes, it works).
5. **YouTube Shorts** of the product (creator partnerships dub these for their audience).
6. **Twitter/X** thread: technical build-in-public story.
7. **LinkedIn**: founder post about the journey, target startup ecosystem.

### What we don't do at launch
- **No paid ads in week 1.** Validate organic conversion first.
- **No press pitching.** Indian tech press picks up products, not pre-products.
- **No conferences.** Wrong audience.

### Launch metrics targets
- Week 1: 5K installs, 1.2K trips generated, 50 paid subs.
- Week 4: 25K installs, 8K trips generated, 350 paid subs.
- Month 3 post-launch: 75K installs, 30K trips generated, 1.6K paid subs.

## Growth loops (the actual flywheel)

We rely on three loops; we measure each independently.

### Loop 1 — **Trip share**
A user finishes their trip → shares to WhatsApp → recipient sees beautiful read-only itinerary → "Open in app to plan your own."
- K-factor target: 0.45 invitations per trip; 25% conversion = 0.11 viral coefficient (sustaining, not viral).
- Optimization: stunning OG images for share links; map preview; reel thumbnails embedded; "Open in Voyago" smart banner.

### Loop 2 — **Creator landing pages**
Creator posts about Goa → caption: "Plan this trip in 60s on Voyago — link in bio" → landing page pre-loads creator's saved reels → user signs up → creator earns referral.
- Aim: 30 active creators by month 6, contributing 25% of installs.

### Loop 3 — **Booking confirmation share**
After booking, "Share your itinerary" toast. Shows hotel + dates + cover image.
- Less viral than Loop 1 but high quality (booked users → booking-intent friends).

## Partnerships

### Tier 1 — affiliate (revenue)
Already covered in `01_BUSINESS_PLAN.md`. Sequence:
- **Month 0-1**: Booking.com (hardest to get for tiny operators — apply early).
- **Month 1-2**: MakeMyTrip Affiliate Network, Agoda, GetYourGuide.
- **Month 3-4**: Headout (activities), Klook (SE Asia outbound).
- **Month 6+**: Skyscanner / Kiwi (flights, low priority).

### Tier 2 — content / distribution
- **Tourism boards**: Kerala Tourism, Goa Tourism, Himachal Tourism. Pitch a verified-DMO badge in app + co-marketing on their channels. Slow but sticky.
- **Card companies**: HDFC Diners, ICICI Sapphiro, AmEx Plat — card-linked offers. Reach via their loyalty partners (e.g., Pine Labs Plural).
- **Travel content publishers**: Tripoto, Treebo blog, LBB. Guest posts; embed Voyago itineraries.

### Tier 3 — distribution within ecosystem
- **Notion**: a free Voyago Notion template for those who still plan there ("This template links to Voyago itinerary").
- **WhatsApp share**: native share-sheet integration with rich preview.
- **Apple share extension** for Safari + Instagram.

## Paid acquisition (start in month 4-5)

We don't pay until LTV/CAC is provably > 4 organically. Then we scale carefully.

### Channels in order of expected ROAS
1. **Meta Ads (Instagram + Facebook)**: video ads of the 60-second magic moment, targeted to saved-travel-reel users, 22-35, India urban.
2. **YouTube pre-roll** on travel content: 6s + 15s skippable.
3. **Google Search**: "trip planner India", "itinerary planner", "goa itinerary" (intent-heavy).
4. **Reddit Ads**: r/IndiaTravel, r/digitalnomad — small budget, high engagement.
5. **TikTok-equivalents (when relevant)**: Moj, Josh — much smaller; experiment, don't depend.

### Creative principles
- Lead with the magic moment (paste → itinerary).
- Show real reels (with permission/contracts).
- Don't say "AI" in the first second; show it.
- Always end with social proof or savings ("Plan in 60 seconds, not 4 hours").

### Budget cadence
- Month 4-5: ₹50K/mo testing.
- Month 6-9: scale winners up to ₹2L/mo.
- Month 10-12: ₹4-6L/mo if ROAS holds.
- Hard kill any campaign with CPI > ₹120 sustained 1 week.

## Pricing experiments

We start with the prices in `01_BUSINESS_PLAN.md` and run tests after month 6:
- Annual at ₹1,999 vs ₹2,499 (most likely the lower price wins on conversion + LTV).
- Pro tier introduction at month 9-12.
- Regional pricing: full price for India, USD pricing 5-7x for international (PPP-aware).

## Retention playbook

The funnel above ends at "subscription"; the unsexy work is keeping them.

### Retention tactics (in priority order)
1. **Trip-end nudge**: 2 days after trip end, push: "How was it? Add a few photos to remember." Drives return.
2. **Inspiration push**: "This week's nature trip ideas near you." Weekly, opt-out, content from creator partners.
3. **Anniversary**: 1 year after first trip, "Where are you off to next?".
4. **Lapsed-user reactivation**: 60 days no app open → email "We added <feature> — want to see?".
5. **Referral perks**: 1 month free for each friend referred who completes a trip.

### Subscription churn defense
- Trial-to-paid: pre-renewal email 3 days out + push 1 day out, "Here's what you'd lose".
- Cancel flow: offer 3 months at 50% before cancel confirms.
- Lifetime offer (Black Friday only): ₹6,999 once for lifetime Plus — drives revenue, narrows churn surface.

## Content strategy

### Voyago Instagram + YouTube account
Cadence:
- 2 reels/week.
- 1 carousel/week.
- 1 long video/month (YouTube): "the science of itinerary AI" — feeds creator curiosity + SEO.

Themes:
- Behind-the-scenes building Voyago.
- Itinerary teardowns: "We tested it on 100 reels of Manali — here's what worked."
- Creator collabs.
- User-submitted trips (with consent).

### Founder personal accounts
- LinkedIn: weekly building-in-public posts. ARR + lessons.
- Twitter: more technical; engineering choices, prompt versions, cost stories.

### SEO blog (`voyago.app/blog`)
Long-tail wins:
- "Best 5-day Goa itinerary for couples"
- "How to plan a Coorg trip in under 10 minutes"
- "The lesser-known beaches in Gokarna"

We use Voyago itself to generate blog drafts (with editorial polish). Each post embeds 1-2 sample itineraries with real "Open in app" CTAs.

## Community

- **Discord** server invite-only at first (waitlist-tier-2 perk), open at public launch.
- Founder spends ~3 hrs/week answering Discord questions.
- Weekly "build with us" thread: features being considered, vote.
- Power users get a "Voyago Insider" badge.

## Metrics dashboard (the one we open every morning)

Posthog dashboard saved as "Daily" with:
- New users (today, 7d trend).
- Trips generated today.
- Funnel: signup → trip → stay click.
- Paid conversions today (count + MRR delta).
- Top extraction failures (fix backlog).
- Top funnel drop-offs.

If any number drops significantly day-over-day, founder investigates before noon.

## 12-month GTM cadence

| Month | Focus | KPI |
|---|---|---|
| 0 | Branding + landing page | 1K waitlist |
| 1 | Beta build, creator outreach | 5K waitlist, 10 creator LOIs |
| 2 | Soft beta, AI tuning | 50 active beta users |
| 3 | **Public launch** | 5K installs, 1K trips, 50 paid |
| 4 | Paid testing | 25K installs, 350 paid, ROAS validation |
| 5 | Creator program live | 15 active creators, 25K trips |
| 6 | Pricing tests | 4% paid conversion, ₹3L MRR |
| 7-8 | First hire (full-stack), retention sprint | 6% paid, ₹6L MRR |
| 9 | Pro tier launch (V2) | 0.5% Pro adoption, ₹10L MRR |
| 10-11 | Tourism board partnerships | 3 boards signed |
| 12 | Series Seed prep / global wedge | ₹15-20L MRR, 250K MAU |

## What we'd kill

If a tactic isn't paying off after 4 weeks of honest effort, it dies. Common kill candidates:
- Reddit ads if CPI > ₹100.
- A creator who doesn't deliver in 30 days.
- Any partnership we're chasing more than 3 months without progress.
- Pro tier if adoption < 0.3% sustained.

## Long-term moats we're building

1. **Catalog moat**: every reel processed enriches our places + aliases. After 100K reels we know the long tail of Indian travel that no competitor has.
2. **Personalization moat**: more trips per user = better ranking. After year 1, we know Kush better than any other planner does.
3. **Creator network moat**: revenue-share contracts that make Voyago links the default in their bios.
4. **Brand moat**: if we become the verb for "plan a trip from saves" in India, we win.
5. **Data partnerships moat (V3)**: aggregated demand data is interesting to OTAs and tourism boards. Sell selectively.

## Hand-off to product

The principle that ties product to GTM: **everything we ship should make one of the funnel steps better, or unlock a loop.** If a feature doesn't ladder to one of those, it's procrastination dressed as building. The phase plan in `06_PHASES.md` is shaped exactly to make the funnel work, in order.
