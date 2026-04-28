# 02 — Voyago Product Spec

> Every screen, every state, every empty state, every error. Mobile-first. iOS and Android via Expo. Web is a read-only viewer + admin until v2.

## Design principles

1. **Reel-in, trip-out in under 60 seconds.** Anything that gets between paste and itinerary is friction.
2. **Mobile-first, thumb-first.** Bottom tabs, bottom sheets, single-thumb reachable actions.
3. **One job per screen.** Plan → Edit → Book are three distinct moments, not a swiss-army page.
4. **Optimistic UX.** Every action looks instant; we reconcile in the background.
5. **Beautiful trumps clever.** This is a Gen-Z product. Travel is aspirational. Make it feel like the thing they save reels about.
6. **Show the work.** When AI is processing, show what it found, not a spinner. "Found 12 places, scoring fits…"

## Brand & visual identity

- **Logo wordmark**: "voyago" — lowercase, geometric sans (Aeonik or similar).
- **Primary color**: deep teal `#0E5C5C`.
- **Accent**: warm coral `#FF6B5B`.
- **Backgrounds**: soft sand `#FAF6F1` (light), inked night `#0B0F12` (dark).
- **Type**: SF Pro / Inter for UI, Fraunces (display, slight) for hero text on key moments only.
- **Iconography**: Lucide. Outline-style, 1.5px stroke.
- **Imagery**: real reel thumbnails wherever possible. Empty states use illustrations, not stock photos.

## Information architecture (mobile)

Bottom tab bar (4 items):

1. **Trips** — list of your trips (default landing)
2. **Discover** — curated reels and creator collections (pull-based, V1.5)
3. **Inbox** — collaboration invites, booking confirmations, notifications
4. **You** — profile, vibe, plan, settings

A persistent floating "+" button (bottom-right) opens **New Trip** sheet from any tab.

## Screen-by-screen

### S1 — Onboarding (first launch)

**Slides** (3 cards, swipeable, skip allowed):

1. *Hero*: "Your saved reels. Your perfect trip." — animated reel-collage.
2. *Reel paste*: "Drop the links. We do the rest." — animated input field.
3. *Itinerary*: "Day-by-day, optimized, editable." — animated trip card.

**CTA**: "Get started" → S2 auth.

State rules:
- Skipped onboarding remembered for 24h; if user reopens app within 24h, skip directly to S2.
- After signup, never show again unless user explicitly resets in settings.

### S2 — Auth (login / signup unified)

Single field: **email or phone**. India-first means phone OTP is primary.

- If `+91` phone: send Razorpay/Twilio OTP, 6 digits, 5min validity.
- If email: send 6-digit OTP via Resend, 10min validity.
- One-tap autofill on iOS/Android for OTP.
- "Continue with Apple" + "Continue with Google" as secondary buttons (smaller).

**States**:
- Default: email/phone field, "Continue".
- OTP sent: 6-digit input, "Resend in 30s" timer, "Edit" link to change phone/email.
- OTP error: shake + inline error "Wrong code. 2 tries left."
- Locked: "Too many tries. Try in 10 minutes." — soft block, tracked server-side.

**Post-auth first-time flow** (S3):
- Vibe quiz.

### S3 — Vibe quiz (first-time, ~30s)

3 questions, swipeable cards, optional skip:

1. **What kind of trips do you like?** (multi-select chips, min 1, max 4)
   - Nature, Adventure, Leisure, Food, Nightlife, Monuments, Beaches, Mountains, Cities, Spiritual
2. **Your travel pace?** (3-option segmented)
   - Relaxed (2-3 things/day), Balanced (4-5), Packed (6+)
3. **Budget per day per person?** (slider with presets)
   - ₹2K Backpacker · ₹5K Comfortable · ₹10K Premium · ₹20K+ Luxury

Answers seed `personalization_profiles`. Skipping uses defaults: balanced pace, comfortable budget, vibe inferred from first trip.

### S4 — Trips list (Tab 1)

**Header**: "Hey [first name]" + small avatar that opens Tab 4.

**Body**: vertically scrolled list of trip cards.

**Trip card** (swipeable):
- Hero image (collage of reels or first place photo).
- Title (auto-generated, editable: "Goa with Aanya, May 2-6").
- Dates badge.
- Status pill (Draft / Processing / Ready / Locked).
- Reel count icon ("📎 7 reels").
- Avatars of collaborators (max 3 visible + count).
- Tap → S5.
- Swipe left → Archive. Swipe right → Duplicate.

**Empty state** (no trips yet):
- Big illustration of a phone with reels exploding into a map.
- "Your first trip is one paste away."
- Primary CTA: "+ New trip".

**Sorted**: most recently active first. Pinned trips at top.

### S5 — Trip detail (the heart of the app)

**Header**: back arrow, title (tap to edit), more menu (share, archive, duplicate, delete).

**Hero strip**: reels carousel (horizontal scroll, square cards).
- Each reel: thumbnail, source icon (Instagram / YouTube), tap to view metadata sheet.
- "+ Add reel" card at end.

**Top stats row**:
- Days · Places · Stays (tap a stat → filter view).

**Body** = day-by-day plan, vertically scrolled.

**Day section**:
- Day header sticky: "Day 2 · Sat, May 3 · Goa" + edit pencil.
- Items as cards in time order.
- Inter-item travel chip ("17 min by scooter") — tappable, opens routing detail.

**Trip item card** (place / meal / stay / transit):
- Image (place photo or stay hero).
- Title + category chip.
- Time window (suggested, editable).
- Bottom row: pin to map · move to other day · edit · remove.

**Bottom action bar** (sticky):
- "Map" (full-screen S6) · "Stays" (S8) · "Share" · primary "Optimize" button (re-runs routing engine).

**States**:
- **Draft**: empty days, "+ Generate from reels" hero CTA.
- **Processing**: skeleton cards + live text "Found 14 places · Ranking fits · Building routes…" with progress (server pushes via Realtime).
- **Ready**: full plan visible.
- **Editing**: presence avatars at top right, items show "User X is editing" pill.
- **Locked**: read-only banner "Trip is locked for travel — unlock to edit".
- **Failed**: friendly error card "Something went wrong. We saved your reels — tap to retry."

### S6 — Map view

Full-screen Mapbox.

- Pins per place, clustered when zoomed out.
- Day color coding (legend bottom).
- Bottom sheet: scrollable list of items, syncs with map.
- Tap pin → bottom sheet expands to show that item.
- Routes drawn between consecutive items (per day).
- Top-right: "Layers" → toggle days, stays, transit.

### S7 — Add reel sheet

Triggered by "+ Add reel" or share-sheet from Instagram/YouTube into Voyago.

Three input modes:
1. **Paste URL** (default tab) — large field, recognizes Instagram and YouTube auto.
2. **Bulk paste** — paste up to 25 URLs at once (one per line).
3. **From your saves** (V2, requires Instagram OAuth — only when user explicitly grants).

After paste:
- URL validation (instant client-side regex).
- Tap "Add" → optimistic insert into reels carousel, status "Queued".
- Background job runs. User gets push when itinerary updates.

**States**:
- Invalid URL: inline error "That's not a reel link we support."
- Already in trip: "Already added — skipping."
- Quota hit (free user, 3rd trip with 50+ reels): "Voyago+ unlocks unlimited reels per trip."

### S8 — Stays (sheet from trip detail)

Tabs at top: All · Ranked for you · Budget · Premium.

**Stay card**:
- Hero image.
- Name, area, rating, price/night.
- Why-it-fits chips ("near 4 of your places", "matches Beach vibe").
- Affiliate badge ("via Booking.com").
- Tap → S9.

**Sort/filter** (top right):
- Distance to centroid · Price · Rating · Review count.
- Filters: budget tier, neighborhoods, amenities (pool, breakfast, etc.).

### S9 — Stay detail + booking

Hero image carousel.

- Name, rating, price summary.
- "Why this fits your trip" — 3 bullets dynamically generated.
- Map mini showing stay vs trip places.
- Amenities, photos, reviews snippet.
- **Primary CTA**: "Book on Booking.com" (or partner) → opens partner web view with affiliate tag.
- Secondary: "Save for later" (adds to trip stays without committing).

Affiliate disclosure visible above the CTA: "We may earn a commission. No extra cost to you."

### S10 — Real-time collaboration (Phase 11)

Activated when a trip has >1 collaborator.

- Presence avatars in header.
- Live cursors (subtle dot showing where each user is in the document).
- "X is typing…" pill on the day they're editing.
- Comments (per item, like Figma): tap an item → "Comment" → small thread.
- Conflict resolution: last-write-wins for simple field edits; CRDT for re-ordering items within a day (lib: `yjs`).
- Toast notifications: "Aanya added Lonely Beach to Day 3".

### S11 — Inbox (Tab 3)

Tabs: All · Trips · Bookings · System.

- Collaboration invites: "Aanya invited you to plan Goa." Accept / Decline.
- Booking confirmations: "Booked The Postcard, Goa for May 3-6 · ₹14,800."
- Trip nudges: "Your trip starts in 7 days — final checklist?".
- System: "Voyago+ trial ends tomorrow."

Each item is one row; tap to detail.

### S12 — You (Tab 4 — profile)

- Avatar + name + email (tap to edit).
- Plan card: "Free · 2/3 itineraries used" with "Upgrade" CTA, or "Voyago+ · renews May 12".
- Vibe section: chips of current vibe, tap to retake quiz.
- Saved places (V1.5): list of places you've saved across trips.
- Settings: notifications, privacy, language, theme, sign out, delete account.

### S13 — Paywall

Triggered when free user tries to:
- Create itinerary #4.
- Use real-time collab on >1 device.
- Use smart routing (auto-optimize).
- Use premium stay ranking ("Ranked for you" tab on S8).

Layout:
- Hero text: "Plan more. Travel better."
- 4 benefits: Unlimited trips · Smart routing · Real-time collab · Premium recs.
- Pricing card: ₹299/mo OR ₹2,499/yr (yearly highlighted, "Save 30%").
- Apple/Google IAP buttons.
- "Restore purchase" link.
- Affiliate disclosure: "We earn nothing extra from your bookings."

### S14 — Booking confirmation

Shown after partner web view returns success (or via webhook).

- Big check + "You're booked!" + property name + dates.
- Trip auto-updates: stay slot filled, routing re-runs.
- Push notification: "Booked The Postcard for May 3-6."

## Key user flows

### F1 — First trip (cold-start)
1. Open app → S1 onboarding → S2 auth → S3 vibe quiz → S4 trips (empty).
2. Tap "+ New trip".
3. **New trip sheet**: name (default "Untitled trip"), destination (free-text or autosuggest), dates (range picker), pace, vibe override.
4. Save → S5 trip detail (Draft state, empty days).
5. Tap "+ Add reel" → S7 paste 5 reels.
6. Tap "Generate from reels" → state = Processing.
7. Live progress in card. Within 60-90s, state = Ready.
8. User scans, swipes, edits.
9. Tap "Stays" → S8 → picks a stay → S9 → books on partner.
10. Push: "Booked!" → trip updated.

### F2 — Collaborative trip
1. User A creates trip (F1 steps 1-7).
2. Tap share → "Invite" → contact picker / SMS / WhatsApp.
3. User B taps link → app deep-link or web read-only view.
4. User B accepts → presence shows in header.
5. Both edit live (Phase 11).

### F3 — Conversion to paid
1. Free user with 3 trips taps "+ New trip".
2. S13 paywall appears.
3. User picks yearly → IAP flow (Apple/Google) → success.
4. Returns to new-trip flow seamlessly.
5. Inbox: "Welcome to Voyago+."

### F4 — Returning user
1. App open → S4 with most recent trip pinned.
2. Trip starts in 3 days → S4 card shows countdown.
3. Tap → S5 → "Final checklist" overlay (V2): packing list (vibe-aware), weather, visa reminder.

## Empty states (catalog)

| Surface | Empty state copy + visual |
|---|---|
| Trips list | "Your first trip is one paste away." + "+ New trip" CTA, illustration |
| Trip detail (no reels) | "Drop your saved reels here. We'll find the places." |
| Trip detail (reels but unprocessed) | "Tap Generate to build your itinerary." |
| Stays | "We'll surface stays once we know where you're going." |
| Inbox | "Nothing new. Go plan something." |
| Discover (V1.5) | "Curated reel collections coming soon. Get notified." |
| Search results 0 | "Hmm, no matches. Try fewer words." |

## Error states (catalog)

| Code | Where | User-facing text | Recovery |
|---|---|---|---|
| `auth.otp.invalid` | S2 | "Wrong code. Try again." | Retype |
| `auth.locked` | S2 | "Too many tries. Hang on 10 minutes." | Wait |
| `media.url.unsupported` | S7 | "We only support Instagram and YouTube right now." | — |
| `media.url.inaccessible` | S7 | "That reel isn't public. Ask the owner to share or paste a different one." | Different URL |
| `extraction.failed` | S5 | "We couldn't read this reel. Try again or skip." | Retry / Remove |
| `quota.free.tripcap` | New trip | S13 paywall | Upgrade |
| `quota.free.reelcap` | S7 | "Free trips are limited to 15 reels. Voyago+ unlocks more." | Upgrade or remove |
| `network.offline` | Any | Banner "You're offline. Changes will sync when you're back." | Auto-retry |
| `payment.failed` | S13 | "Payment didn't go through. Try another method." | Different card / UPI |

## Notifications (push + email)

| Event | Push | Email | In-app inbox |
|---|---|---|---|
| OTP request | — | sometimes | — |
| Trip processing complete | yes | — | yes |
| Trip processing failed | yes | — | yes |
| Collab invite received | yes | yes | yes |
| Collab accepted by friend | yes | — | yes |
| Booking confirmed | yes | yes | yes |
| Trip starts in 7 days | yes | — | yes |
| Trip starts tomorrow | yes | — | yes |
| Voyago+ trial ending | yes | yes | yes |
| Payment failed (renewal) | yes | yes | yes |

Push uses Expo push tokens via FCM/APNS. Email uses Resend. SMS uses Twilio (OTP only — costs add up).

## Voice & copy guidelines

- **Tone**: warm, knowing, low-key witty. Like a well-traveled friend who's planned 100 trips.
- **Don't**: corporate, AI-jargon ("our advanced ML model…"), apologetic ("Sorry, we couldn't…").
- **Do**: direct, short, action-oriented ("Drop a reel. We'll handle it.").
- **Names**: never call AI "AI" in user-facing text. Say "Voyago" or "we".
- **Numbers**: round and human ("90 seconds", not "78s").

## Accessibility

- Color contrast: WCAG AA minimum (4.5:1 for body text).
- Font scaling: respect OS settings up to 200%.
- VoiceOver / TalkBack: every interactive element labeled.
- Reduced motion: if user has it on, replace transitions with cross-fades.
- Color-blind safe: never rely on color alone (status pills include icons + text).
- Tap targets: 44pt minimum.

## Localization

- **Launch**: English.
- **Phase 2 (post-launch +3 months)**: Hindi.
- **Phase 3**: Tamil, Bengali, Marathi, Spanish, Bahasa.
- All strings in i18n JSON files from day 1 — no hardcoded copy in components.
- Date/time/currency formatted per locale (`react-intl`).

## Web app (read-only at launch)

- Public trip share links: `voyago.app/t/<slug>` show a beautiful read-only itinerary.
- SEO: server-rendered on Next.js, OG tags with hero image.
- "Open in app" smart banner at top.
- Admin app at `voyago.app/admin` (auth-gated, founder + future ops team).

## Settings catalog

- Notifications: push on/off per category (trips, collab, bookings, system).
- Privacy: download my data, delete my account, marketing emails on/off.
- Language.
- Theme: System / Light / Dark.
- Region: India / Other (controls currency, default partners).
- Connected accounts: Instagram / YouTube (V2 OAuth-based).
- Subscription: status, billing, cancel.
- About: version, terms, privacy policy, contact, attributions.
- Sign out · Delete account (red, requires re-auth + 30-day grace).

## What we explicitly cut from V1 product

- In-app messaging between collaborators (use existing chat apps).
- Photo upload from camera roll to a trip (lightboxes / journals are a V2 idea).
- Booking flights inside the app (link out only).
- Currency conversion (V2 — display only USD/INR at launch).
- Offline access (V2).
- iPad / tablet optimization (V2).
- Apple Watch / Android Wear (V2).

## Definition of done for product

A trip flow is "done" when:
- Empty state, loading state, processing state, ready state, error state are all designed and implemented.
- All copy is finalized in the i18n file (no `TODO copy`).
- Posthog events fired at every key step (paste, generate, item-add, item-remove, share, book).
- Sentry is wired for unexpected errors with breadcrumbs.
- Accessibility audit passes (no contrast or label warnings).
- Manual test checklist in `06_PHASES.md` is checked.
