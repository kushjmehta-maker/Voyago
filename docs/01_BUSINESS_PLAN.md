# 01 — Voyago Business Plan

> The numbers, the model, and the path from zero revenue to a venture-scale outcome.

## 1. Problem

Travel inspiration has moved from blogs and TripAdvisor to short-form video. Indians under 35 save reels to "Travel" collections constantly — Goa, Manali, Bali, Vietnam — but when it's time to plan, those reels are scattered across:

- Instagram saved collections (no export, no captions, can't search)
- WhatsApp/iMessage forwards from friends ("we have to go here")
- YouTube watch-later
- Screenshots in Photos
- Notes app links

The user ends up doing one of three things:
1. Spending 4-12 hours stitching together a Notion doc / Google Sheet / Notes page, manually pulling place names from reels and pasting them into Maps.
2. Paying a travel agent ₹3,000–₹15,000 to plan a generic itinerary that doesn't reflect what they actually saved.
3. Giving up and going to a known destination (Goa again).

The friction is real, repeated, and currently has no good solution. Wanderlog, TripIt, and Roadtrippers exist but none ingest reels — all require manual entry. Indian players (HolidayIQ, Tripoto) are content-led, not planning-led.

## 2. Solution

Voyago is the first **reel-native** trip planner. Three-step value prop:

1. Paste reel links (or share-sheet from Instagram/YouTube into the app).
2. Pick a vibe + dates + pace.
3. Get a day-by-day itinerary with stays, routing, and timing — editable, shareable, bookable.

### Why this is defensible
- **Data moat**: every reel processed makes our place catalog richer — landmark recognition, India-specific landmarks, lesser-known cafés and viewpoints that don't exist on TripAdvisor.
- **Personalization moat**: every trip refines the user's vibe profile. A user who took 3 nature trips with us gets better nature recs than they'd get from a generic engine.
- **Distribution moat (built over time)**: creator partnerships — popular travel reel creators get a "plan this trip" link in their bio, with revenue share. This brings users at zero CAC.
- **Switching cost**: once a user has 5+ trips, their vibe profile, saved places, and trip history make switching painful.

## 3. Market sizing (TAM / SAM / SOM)

### TAM — addressable globally
- **Global Gen-Z + millennial leisure travelers (18-40)**: ~1.2B people.
- **Annual leisure trip spend per traveler (median, 2-7 day trips)**: ~$420.
- **Global TAM**: ~$500B in trip spend annually. Voyago captures a share via affiliate (~6% take rate effective ceiling) + subscription.
- **Realistic global TAM for this product**: $500B × 6% = $30B affiliate; subscription $15/mo × 1.2B × 5% paid penetration = $10.8B. Combined order of magnitude: **$40B+**.

### SAM — serviceable, India-first
- **Indian outbound + domestic leisure travelers 22-35**: ~85M people (NSO + WTTC 2024 estimates).
- **Of those, smartphone-first reel-driven planners**: ~60% = 51M.
- **Annual trip spend** (domestic + outbound, this segment): ₹85,000 ≈ $1,020 per traveler.
- **SAM**: 51M × $1,020 = **$52B annually**. Affiliate ceiling 6% = $3.1B. Subscription ceiling at ₹2,499/yr × 5% paid = $625M. **SAM order of magnitude: $3.7B**.

### SOM — what we can realistically capture in 36 months
- **Year 1**: 100K MAU, 4% paid → 4K subscribers, ₹2,499/yr ARPU paid → ₹1Cr subscription. Affiliate 22% attach rate × ~120K trips × ₹420/trip → ₹1.1Cr affiliate. **Total: ₹2.1Cr (~$250K)**.
- **Year 2**: 750K MAU, 6% paid → 45K subscribers → ₹11.2Cr subscription. ~900K trips × ₹450/trip × 22% attach → ₹8.9Cr affiliate. **Total: ₹20Cr (~$2.4M)**.
- **Year 3**: 3M MAU, 7% paid + global expansion → ₹70-90Cr (~$8-10M). **Series A trigger**.

These numbers assume product-market fit by month 6 (defined as paid conversion >3% sustained 4 weeks).

## 4. Competitive landscape

| Player | Strengths | Weaknesses vs us |
|---|---|---|
| **Wanderlog** | Best collaborative editing in market; web + mobile; freemium | No reel ingestion, manual entry, no India catalog, no stay/activity affiliate revenue at scale |
| **TripIt** | Strongest itinerary aggregation from emails | Backwards-looking (post-booking), not planning |
| **Google Travel** | Map integration, hotel search | Generic, no personalization, no creator content |
| **MakeMyTrip / EaseMyTrip** | Booking dominance in India | Booking-first, planning is ad hoc |
| **Tripoto / HolidayIQ** | India content + creator network | Content-led, not tooling-led; planning UX weak |
| **TripAdvisor** | Reviews catalog | Stale UX, no Gen-Z relevance |
| **GPT/Claude direct** | Generates itineraries | No reels, no booking, no collaboration, no persistence |
| **Layla / Mindtrip / Roam Around** | AI itinerary chatbots, growing fast | No reel ingestion, weak place catalog in India, no native mobile, no booking flow |

**Our wedge against AI chatbot competitors**: reel ingestion + India-first place catalog + native mobile + booking flow. Anyone of these is a project; together they're a product.

## 5. Business model — the math

### Revenue streams

**A. Subscriptions (Voyago+)**
- ₹299/mo or ₹2,499/yr (~17% annual discount) in India.
- $4.99/mo or $39.99/yr in global markets.
- Free tier capped at 3 lifetime itineraries — designed to convert at trip #4 when user is hooked.

**B. Affiliate revenue (default for all users, free or paid)**
- Stays: 4-7% of booking value (Booking.com, MakeMyTrip, Agoda).
- Activities/experiences: 8-15% (GetYourGuide, Klook, Headout).
- Flights (V2): 0.5-1.5% (Skyscanner, Kiwi). Low margin, included only because users expect it.

**C. B2B partnerships (V2)**
- White-label for creators: top travel creator gets a custom-branded planner page; revenue split 70/30.
- Tourism boards: paid placement for verified DMOs (e.g., Kerala Tourism). Sponsored content marked as such.

**D. Data licensing (V3, ethically careful)**
- Aggregated, anonymized destination demand data sold to tourism boards and OTAs. Not user-level. Not personalizable.

### Cost structure (per active user, monthly)

| Cost line | Free user | Paid user |
|---|---|---|
| Supabase + Upstash | ₹4 | ₹4 |
| Hosting (Vercel + Railway) | ₹3 | ₹3 |
| LLM API (Claude) | ₹6-12 (caps via free-tier processing limits) | ₹15-30 |
| Google Places + Mapbox | ₹2 | ₹4 |
| Push + email + SMS | ₹1 | ₹2 |
| Payment processing (paid only) | — | ₹6 (2% on ₹299) |
| **Total monthly cost** | **~₹16** | **~₹49** |

Gross margin per paid user: (₹299 − ₹49) / ₹299 = **84%**.
Gross margin on affiliate: ~95% (no COGS beyond LLM + hosting amortization).

### Unit economics (target, month 12)

- **CAC** (blended, organic-led): ₹35-60.
- **Activation rate** (signup → first itinerary completed): 65%.
- **Trial-to-paid** (when user hits 3-itinerary cap): 11%.
- **Monthly churn** (paid): 6%.
- **LTV (paid user)**: ARPU ₹299 × Gross margin 84% × Lifetime 16.5mo = **₹4,140**.
- **LTV (free user, affiliate-only)**: ₹85/mo blended × 95% margin × 5mo retention = **₹400**.
- **Blended LTV** (4% paid mix): 0.04 × 4140 + 0.96 × 400 = **₹550**.
- **LTV:CAC** at month 12: ≥ 9:1.

## 6. The 36-month financial model (summary)

> Detailed monthly model in `docs/01a_FINANCIAL_MODEL.md` (to be created from this template if needed for fundraising).

### Year 1 (months 1-12)

| Quarter | MAU | Paid subs | Subscription rev (₹) | Affiliate rev (₹) | Total rev (₹) | OpEx (₹) | Net (₹) |
|---|---:|---:|---:|---:|---:|---:|---:|
| Q1 (build) | — | — | 0 | 0 | 0 | 80,000 | -80,000 |
| Q2 (soft launch) | 2,500 | 30 | 27,000 | 18,000 | 45,000 | 1,40,000 | -95,000 |
| Q3 | 18,000 | 380 | 3,40,000 | 2,80,000 | 6,20,000 | 4,80,000 | +1,40,000 |
| Q4 | 95,000 | 3,200 | 28,80,000 | 22,40,000 | 51,20,000 | 32,00,000 | +19,20,000 |

Year 1 revenue ~**₹58L (~$70K)**. Break-even by Q3. Bootstrappable.

### Year 2 — push for ₹20Cr

- Hire #1: senior full-stack (₹40L/yr cash) at month 14.
- Hire #2: growth marketer (₹25L/yr) at month 16.
- Hire #3: AI/ML engineer (₹50L/yr) at month 20.
- Marketing budget scales to ₹6L/mo by month 24.
- Series Seed (₹6-12 Cr) raise around month 18 if growth supports it.

### Year 3 — global, ₹70-90Cr revenue, Series A

- Localize for SE Asia (Singapore, Indonesia, Thailand) months 28-32.
- USD pricing live globally month 30.
- Series A (₹40-80Cr) month 30-34 against ₹3-4Cr ARR.

## 7. Funding strategy — solo-founder mode

### Phase 0: Bootstrap (months 0-6)
- **Spend**: ~₹4-6L total (infra + LLM credits + Apple/Google dev fees + a few designs).
- **Source**: founder savings.
- **Goal**: ship Phases 1-10, hit 5K MAU, prove paid conversion >3%.

### Phase 1: Friends & angels (months 6-12) — optional
- **Raise**: ₹40-80L on a SAFE at ₹6-10Cr cap.
- **Use**: 1 hire (senior full-stack), 6mo runway, marketing seed.
- **Trigger**: only raise if growth requires it. Bootstrappable to ₹50L+ MRR.

### Phase 2: Pre-seed/Seed (month 12-18)
- **Raise**: ₹6-12 Cr at ₹40-80Cr post.
- **Lead**: Sequoia Surge / Accel / Lightspeed / Stellaris / Blume.
- **Pitch**: "We turn the most used social discovery channel for travel into the most efficient planning surface — and we monetize the booking attach."
- **Metrics needed**: ₹2-4 Cr ARR, NDR > 100% on paid, weekly active itineraries growing 12% MoM.

### Phase 3: Series A (month 24-32)
- **Raise**: ₹40-80 Cr at ₹250-500 Cr post.
- **Use**: international expansion, AI moat investment, brand spend.

### What we don't do
- We don't raise before product-market fit. Bad valuations on bad terms kill solo founders.
- We don't sell equity for marketing — affiliate revenue funds growth.
- We don't do convertibles to angels who can't help.

## 8. Partnerships — phase by phase

### Pre-launch (month 0-3)
- **Razorpay**: payment partner. Standard rate (~2%).
- **Supabase**: infra credit ($300 startup, plus $5K via accelerators if applicable).
- **Anthropic**: Claude API credits via startup program (apply month 1).

### Launch (month 3-6)
- **MakeMyTrip Affiliate Network**: stay + activity bookings.
- **Booking.com Affiliate**: international stays.
- **GetYourGuide / Headout**: activities and experiences.
- **EaseMyTrip Affiliate**: flights linkout (low priority).

### Growth (month 6-18)
- **5-15 travel creators** via revenue share (white-label landing pages).
- **Tourism boards**: Kerala, Goa, Himachal, Rajasthan first. Verified DMO badge in app + co-marketing.
- **Klook** (SE Asia activities) — for outbound trips from India.

### Scale (month 18+)
- **Skyscanner / Kiwi**: flight metasearch affiliate.
- **HDFC / ICICI / AmEx travel cards**: card-linked offers.
- **Airbnb**: when their affiliate API opens up to small partners (currently restricted).

## 9. Pricing power — what we can charge

### India market sensitivity
- ₹299/mo is below the price ceiling for productivity apps in India (Notion ₹399, Spotify ₹119).
- ₹2,499/yr maps to "two coffees a month" — easy yes for someone planning even one trip.
- Voyago Pro at ₹999/mo is for planners doing 4+ trips a year; expect <1% take rate but high LTV.

### Global market (year 2+)
- $4.99/mo, $39.99/yr (USD).
- $9.99/mo Pro tier.

### What we never charge for
- Reading itineraries shared with you (collaboration receive-only is free forever).
- Affiliate disclosure visibility (free, by law and ethics).
- Data export (your trips are yours).

## 10. Risks and mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| **Instagram restricts reel link metadata access** | High | High | Build oEmbed + share-sheet ingestion paths; user pastes the URL or shares from Instagram, never scrape unauthenticated. See `docs/10_LEGAL_COMPLIANCE.md`. |
| **YouTube quota limits choke us** | Medium | Medium | Cache aggressively, batch, use `youtube-dl` only for user-pasted public URLs. Pre-warm with creators who opt in. |
| **LLM costs balloon** | Medium | Medium | Tiered processing (free users get Haiku, paid get Sonnet); cache extractions per URL hash; graceful degradation to caption-only when frame extraction fails. |
| **Big tech enters** (Google Travel, Booking AI) | Medium | High | Move fast; lock in creator network; build data moat; India-specific catalog they won't bother building. |
| **Affiliate rate changes** | High | Medium | Multiple affiliate partners per category; never depend on one provider for >40% of revenue. |
| **DPDP Act enforcement gets strict** | Medium | High | Privacy by design from day 1: minimal data, RLS everywhere, India-region storage, DPO assigned (founder initially). |
| **Founder bandwidth** | High | High | Modular monolith means most phases can be built by Claude Code with founder oversight; first hire is operational, not engineering. |

## 11. Success metrics (the dashboard)

### North star: **weekly itineraries generated**

### Top-line (track weekly)
- Weekly Active Users (WAU)
- Weekly itineraries generated
- 7-day retention of new users
- Paid subscribers (count, MRR)
- Affiliate gross merchandise value (GMV)
- Affiliate revenue (after attribution windows)

### Activation funnel
- Signup → first reel pasted: **target 80%** within 5 minutes
- Reel pasted → itinerary generated: **target 92%** (failures = AI extraction issues)
- Itinerary generated → trip saved (not abandoned): **target 75%**
- Trip saved → at least one affiliate click: **target 40%**
- Affiliate click → confirmed booking (28-day attribution): **target 8%**

### Health
- LLM cost per processed reel
- Median time from URL paste to itinerary draft
- p95 itinerary draft time
- Crash-free sessions on mobile
- API p99 latency

## 12. Why this works

This isn't another AI chatbot for trips. It's a **product** that solves a specific, repeated, painful workflow for a specific, valuable user segment, monetized through rails that already work (subscription + affiliate), in a market (India travel) that is structurally underserved by tooling and over-served by booking. Defensibility comes from data, personalization, and creator distribution — none of which a hackathon or a chatbot can replicate.

The build is hard but bounded: 13 phases, ~12 weeks for the MVP at solo-founder pace with Claude Code. Affiliate revenue lights up at week ~10 (Phase 10). After that, every itinerary generated is a probabilistic revenue event.

If we hit ₹20 Cr ARR at end of year 2 (a reasonable mid-case), Series A is straightforward at the unit economics described. If we miss, the bootstrap path to a ₹3-5 Cr cash-flowing lifestyle business is also straightforward — both are good outcomes, neither requires heroics.
