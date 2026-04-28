# 05 — Voyago API Contracts

> Every endpoint Voyago exposes. REST + JSON + Zod. The contract here is the source of truth — if the code disagrees with this doc, the doc is right and the code is a bug.

## Conventions

- Base URL: `https://api.voyago.app` (prod), `https://api-staging.voyago.app` (staging), `http://localhost:4000` (dev).
- All routes are versioned: `/v1/...`. Breaking changes ship `/v2/...`; old versions deprecated with 6-month sunset.
- Content type: `application/json; charset=utf-8`.
- Auth: `Authorization: Bearer <access_token>` header. Public routes are explicitly marked.
- Idempotency: `Idempotency-Key: <uuid>` required on POST that creates resources. Server stores response for 24h.
- Correlation: `X-Correlation-Id` accepted; if absent, server generates and returns it.
- Rate limit: per-user per-route token bucket; headers `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`.
- Pagination: cursor-based on lists. `?cursor=<opaque>&limit=20` (max limit 100). Response includes `meta.next_cursor`.
- Errors: standardized envelope (see "Error envelope" below).

## Response envelope

### Success
```json
{
  "data": { ... },
  "meta": { "requestId": "...", "next_cursor": null }
}
```

### Error
```json
{
  "error": {
    "code": "trip.not_found",
    "message": "Trip not found.",
    "details": { ... }
  },
  "meta": { "requestId": "..." }
}
```

HTTP status:
- 200 OK — read success
- 201 Created — resource created
- 202 Accepted — async accepted
- 204 No Content — delete or no-payload success
- 400 Bad Request — validation
- 401 Unauthorized — no/expired token
- 403 Forbidden — auth ok but not allowed
- 404 Not Found
- 409 Conflict — duplicate/state
- 422 Unprocessable Entity — semantic invalid
- 429 Too Many Requests
- 500 Internal — unexpected
- 503 Service Unavailable — dependency down

## Error code catalog

```
auth.otp.invalid              auth.otp.expired         auth.otp.locked
auth.session.expired          auth.session.revoked
auth.invalid_credentials
plan.limit.trips              plan.limit.reels         plan.feature_locked
trip.not_found                trip.illegal_state       trip.access_denied
media.url.unsupported         media.url.inaccessible   media.dup_in_trip
extraction.failed             extraction.timeout
place.not_found
routing.failed
stay.unavailable              stay.partner_error
booking.tracking_failed
collab.invite.invalid         collab.invite.expired    collab.too_many_collaborators
notif.send_failed
rate_limit.exceeded
idempotency.conflict
validation.invalid
internal.unexpected
```

## Auth flows

### `POST /v1/auth/otp/request`
**Public.** Issue a one-time code.

Body:
```ts
z.object({
  channel: z.enum(['phone','email']),
  destination: z.string().min(3).max(200),
  // for phone, must be E.164 (+91XXXXXXXXXX)
})
```

Response 200:
```json
{ "data": { "expires_at": "2026-04-27T12:05:00Z", "attempts_left": 3 } }
```

Errors: `validation.invalid`, `rate_limit.exceeded`.

Rate limit: 5 per destination per hour.

### `POST /v1/auth/otp/verify`
**Public.** Exchange code for tokens.

Body:
```ts
z.object({
  channel: z.enum(['phone','email']),
  destination: z.string(),
  code: z.string().regex(/^\d{6}$/),
  device: z.object({
    platform: z.enum(['ios','android','web']),
    deviceId: z.string().min(1).max(128).optional(),
    expoPushToken: z.string().optional(),
  }).optional(),
})
```

Response 200:
```json
{
  "data": {
    "user": { "id": "...", "phone": "+91...", "plan": "free", "isNew": true },
    "tokens": {
      "access": "eyJ...",
      "accessExpiresAt": "2026-04-27T12:20:00Z",
      "refresh": "rt_...",
      "refreshExpiresAt": "2026-05-27T12:05:00Z"
    }
  }
}
```

Errors: `auth.otp.invalid`, `auth.otp.expired`, `auth.otp.locked`.

### `POST /v1/auth/refresh`
Body: `{ refresh: string }`. Returns new access + refresh (rotated).

Errors: `auth.session.expired`, `auth.session.revoked`.

### `POST /v1/auth/logout`
Body: `{ refresh: string }`. Revokes the refresh token + active sessions for that device.

### `GET /v1/me`
Returns the authenticated user object + entitlements + profile.

Response:
```json
{
  "data": {
    "id": "...",
    "phone": "+91...",
    "email": null,
    "plan": "plus",
    "planRenewsAt": "2027-04-27T00:00:00Z",
    "tripsLifetimeCount": 7,
    "entitlements": {
      "maxTripsLifetime": null,
      "maxReelsPerTrip": null,
      "smartRouting": true,
      "realtimeCollab": true,
      "premiumStays": true
    },
    "profile": {
      "displayName": "Kush",
      "avatarUrl": null,
      "preferredCurrency": "INR",
      "timezone": "Asia/Kolkata"
    }
  }
}
```

### `PATCH /v1/me`
Update profile fields (`displayName`, `avatarUrl`, `preferredCurrency`, `marketingOptIn`, `expoPushToken`).

### `GET /v1/me/sessions`
List active sessions.

### `DELETE /v1/me/sessions/:id`
Revoke a specific session.

### `POST /v1/me/delete-account`
Initiates 30-day deletion grace period. Returns `{ deletionScheduledFor: ISO }`. See `10_LEGAL_COMPLIANCE.md` for behavior during grace.

## Personalization

### `GET /v1/me/personalization`
```json
{
  "data": {
    "vibes": ["nature","food"],
    "defaultPace": "balanced",
    "defaultBudget": "comfortable"
  }
}
```

### `PUT /v1/me/personalization`
Body validated by `PersonalizationProfileSchema`.

## Trips

### `POST /v1/trips`
Create a draft trip.

Headers: `Idempotency-Key` required.

Body:
```ts
z.object({
  title: z.string().max(120).optional(),
  destination: z.string().max(120).optional(),
  startDate: z.string().date().optional(),
  endDate: z.string().date().optional(),
  pace: z.enum(['relaxed','balanced','packed']).optional(),
  vibes: z.array(z.string()).max(6).optional(),
  budgetTier: z.enum(['backpacker','comfortable','premium','luxury']).optional(),
}).refine(d => !d.startDate || !d.endDate || d.endDate >= d.startDate)
```

Response 201:
```json
{
  "data": {
    "id": "...",
    "title": "Untitled trip",
    "state": "draft",
    "ownerId": "...",
    "createdAt": "2026-04-27T12:00:00Z"
  }
}
```

Errors: `plan.limit.trips`, `validation.invalid`.

### `GET /v1/trips`
Query: `?state=draft|ready|locked&cursor=&limit=20`.

### `GET /v1/trips/:tripId`
Returns the trip with days, items, media summary.

```json
{
  "data": {
    "id": "...",
    "title": "Goa with Aanya",
    "state": "ready",
    "destination": "Goa",
    "startDate": "2026-05-02",
    "endDate": "2026-05-06",
    "pace": "balanced",
    "vibes": ["beaches","food"],
    "totalReels": 7,
    "totalItems": 22,
    "days": [
      {
        "id": "...",
        "dayIndex": 0,
        "date": "2026-05-02",
        "items": [
          {
            "id": "...",
            "kind": "place",
            "title": "Anjuna Beach",
            "place": { "id": "...", "geo": { "lat": 15.5743, "lng": 73.7407 } },
            "startAt": "16:30",
            "endAt": "18:30",
            "travelMinutesToNext": 12,
            "travelMode": "scooter"
          }
        ]
      }
    ],
    "collaborators": [
      { "userId": "...", "displayName": "Aanya", "role": "editor" }
    ]
  }
}
```

### `PATCH /v1/trips/:tripId`
Update fields. Restricted by state (e.g., can't change `startDate` if `state=locked`).

### `POST /v1/trips/:tripId/duplicate`
Body: `{ title?: string }`. Returns a fresh trip in `draft`.

### `DELETE /v1/trips/:tripId`
Soft delete (sets `deleted_at`). Returns 204.

### `POST /v1/trips/:tripId/generate`
Triggers itinerary engine.

Headers: `Idempotency-Key` required.

Body:
```ts
z.object({
  rebuild: z.boolean().default(false),  // wipe existing items first
}).optional()
```

Behavior:
- 202 Accepted; trip transitions to `processing`.
- Real-time updates pushed via Supabase channel `trip:<tripId>`.
- Errors: `plan.feature_locked` (free user trying with too few reels?), `trip.illegal_state`.

### `POST /v1/trips/:tripId/optimize`
Re-runs routing on existing items. State → `optimizing` → `ready`.

Free tier: returns `plan.feature_locked` (smart routing is paid).

### `POST /v1/trips/:tripId/lock`
Manual lock for travel mode.

### `POST /v1/trips/:tripId/archive`

## Trip days & items

### `POST /v1/trips/:tripId/days`
Manual day add (rare).

### `POST /v1/trips/:tripId/items`
Add a custom item.

Body:
```ts
z.object({
  dayId: z.string().uuid(),
  kind: z.enum(['place','meal','stay','transit','note','custom']),
  title: z.string().min(1).max(200),
  placeId: z.string().uuid().optional(),
  stayId: z.string().uuid().optional(),
  startAt: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  endAt: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  notes: z.string().max(2000).optional(),
  pinned: z.boolean().default(false),
})
```

### `PATCH /v1/trips/:tripId/items/:itemId`
Update fields, including `dayId` (move between days) and `position`.

### `DELETE /v1/trips/:tripId/items/:itemId`

### `POST /v1/trips/:tripId/items/:itemId/move`
Body: `{ dayId, position }`.

## Media (reel ingestion)

### `POST /v1/trips/:tripId/media`
Attach a reel URL.

Headers: `Idempotency-Key` (often the URL hash).

Body:
```ts
z.object({
  url: z.string().url(),
})
```

Validation:
- Must match Instagram (`/reel/`, `/p/`) or YouTube (`/shorts/`, `/watch?v=`) patterns.
- Other URLs return `media.url.unsupported`.

Response 202:
```json
{
  "data": {
    "id": "...",
    "tripId": "...",
    "source": "instagram",
    "sourceUrl": "https://www.instagram.com/reel/abc/",
    "status": "pending"
  }
}
```

Errors: `plan.limit.reels`, `media.url.unsupported`, `media.dup_in_trip`.

### `POST /v1/trips/:tripId/media/bulk`
Body: `{ urls: string[] }` (max 25).

Returns: `{ accepted: MediaAsset[], rejected: { url, reason }[] }`.

### `GET /v1/trips/:tripId/media`
List media for a trip.

### `DELETE /v1/trips/:tripId/media/:mediaId`
Removes a reel and the items derived from it (with confirmation flag).

Body: `{ confirmRemoveDerivedItems: boolean }`.

### `POST /v1/trips/:tripId/media/:mediaId/retry`
Re-queue extraction. Allowed when `status='failed'`.

## Places (read-only public catalog)

### `GET /v1/places/:placeId`
Returns place + images + a few aliases.

### `GET /v1/places/search?q=&near=&limit=`
Trigram search bounded by geo box.

## Stays

### `GET /v1/trips/:tripId/stays`
Returns ranked stays for the trip.

Query: `?budget=backpacker|comfortable|premium|luxury`.

```json
{
  "data": [
    {
      "stay": { "id": "...", "name": "The Postcard Goa", "geo": {...}, "rating": 4.7, "priceTier": 3, "heroImageUrl": "..." },
      "score": 0.91,
      "reasons": [
        { "label": "near 4 of your places", "weight": 0.4 },
        { "label": "matches Beaches vibe", "weight": 0.3 },
        { "label": "in your budget", "weight": 0.2 }
      ],
      "offer": { "totalPriceInr": 14800, "perNightInr": 3700, "checkIn": "2026-05-02", "checkOut": "2026-05-06", "partner": "booking" },
      "affiliateUrl": "https://www.booking.com/...?aid=...&label=trk_..."
    }
  ]
}
```

Free tier: returns 5 stays unranked-by-personalization (just nearby + popular). Paid: top 20 ranked.

### `GET /v1/stays/:stayId`
Detail view.

### `POST /v1/trips/:tripId/stays/:stayId/select`
User adds a stay to their trip (creates a `trip_item` of kind `stay`).

### `POST /v1/trips/:tripId/stays/:stayId/click`
Records a click + redirects.

Returns `{ data: { redirectUrl: string } }`. Frontend follows redirect.

## Collaboration

### `POST /v1/trips/:tripId/collaborators`
Invite a collaborator.

Body:
```ts
z.object({
  inviteeEmail: z.string().email().optional(),
  inviteePhone: z.string().optional(),
  role: z.enum(['viewer','editor']).default('editor'),
}).refine(d => d.inviteeEmail || d.inviteePhone)
```

Behavior:
- If invitee has an account, creates a `trip_collaborators` row + sends in-app + push.
- If not, generates an `invite_token` + sends email/SMS with `voyago.app/invite/<token>`.

Free tier: max 1 collaborator per trip. Paid: unlimited (cap at 10 for product reasons).

### `POST /v1/invites/:token/accept`
**Public** (only requires the token). Accepting also signs the user in via OTP if needed.

### `DELETE /v1/trips/:tripId/collaborators/:userId`
Remove a collaborator. Owner only.

### `POST /v1/trips/:tripId/realtime-token`
Issues a Supabase Realtime channel token scoped to this trip.

Response: `{ token: string, channel: "trip:<id>", expiresAt: ISO }`.

### `POST /v1/trips/:tripId/comments`
Body: `{ itemId?: string, parentId?: string, body: string }`.

### `GET /v1/trips/:tripId/comments`
List comments.

### `PATCH /v1/trips/:tripId/comments/:commentId`
Edit or resolve.

## Booking

### `POST /v1/trips/:tripId/bookings/click`
Generic affiliate click for any external opportunity. Returns `redirectUrl`.

Body:
```ts
z.object({
  partnerSlug: z.string(),
  externalId: z.string(),  // e.g., the stay's external id
  context: z.enum(['stay','activity']),
  trackingMetadata: z.record(z.string()).optional(),
})
```

### `POST /v1/webhooks/booking/:partnerSlug`
**Server-to-server**. Partner conversion webhook. HMAC-signed.

Headers: `X-Voyago-Signature: hmac-sha256=...`.

Body: partner-specific; we normalize and write `affiliate_events` of type `conversion`.

## Notifications

### `GET /v1/me/notifications`
Inbox feed.

### `POST /v1/me/notifications/:id/read`
Mark single read.

### `POST /v1/me/notifications/read-all`

### `GET /v1/me/notification-preferences`

### `PUT /v1/me/notification-preferences`

## Subscriptions (IAP + Razorpay)

### `POST /v1/billing/iap/verify`
Body: `{ platform: 'apple'|'google', receipt: string }`.

Backend verifies with Apple/Google, updates `users.plan`, returns updated entitlements.

### `POST /v1/billing/razorpay/order`
Body: `{ plan: 'plus_monthly' | 'plus_yearly' }`.

Returns Razorpay order ID + key.

### `POST /v1/billing/razorpay/verify`
Body: `{ orderId, paymentId, signature }`.

### `POST /v1/billing/cancel`
Cancels at end of period. Returns updated `planRenewsAt`.

### `POST /v1/webhooks/razorpay`
**Server-to-server**, HMAC-signed.

## Admin (auth-gated, `is_admin=true`)

### `GET /v1/admin/dashboard`
- Daily user counts, active subscriptions, MRR, GMV, top extraction failures.

### `GET /v1/admin/users?q=`
Search users; PII access logged.

### `POST /v1/admin/users/:id/grant-plan`
Body: `{ plan: 'plus'|'pro', durationDays: number, reason: string }`. Audited.

### `POST /v1/admin/extractions/:id/reprocess`

### `GET /v1/admin/affiliate/ledger?month=YYYY-MM`

### `PUT /v1/admin/config/:key`
Updates `app_config`. Audit logged.

## Health & ops

### `GET /health`
**Public.** Returns 200 with quick checks.

```json
{ "status": "ok", "version": "1.4.2", "uptimeSeconds": 12345, "checks": { "db": "ok", "redis": "ok" } }
```

### `GET /metrics`
Prometheus exposition. Restricted to internal IPs / Grafana scrape.

## Realtime channels (Supabase)

Not REST, but contract-relevant:

- `trip:<tripId>` — server broadcasts:
  - `processing.progress`: `{ stage, percent, message }`
  - `state.changed`: `{ from, to }`
  - `item.added` / `item.updated` / `item.removed`
  - `presence.joined` / `presence.left`
  - `comment.added`

Clients subscribe with realtime token from `POST /v1/trips/:tripId/realtime-token`.

## Idempotency rules

- All `POST` that create a resource MUST honor `Idempotency-Key`.
- Server hashes (request URL + user + body) and stores response under the key.
- Replay returns 200 with the original response and header `X-Idempotent-Replay: true`.
- Conflict (same key, different body) returns 409 `idempotency.conflict`.

## Pagination examples

```
GET /v1/trips?cursor=eyJpZCI6...&limit=20
→
{
  "data": [ ... ],
  "meta": { "next_cursor": "eyJpZCI6...next", "limit": 20 }
}
```

`next_cursor` is null when no more.

## Search params and sorting

- Always pass filters via query string.
- Sorting: `?sort=field` or `?sort=-field` (descending).
- Multi-sort: `?sort=-rating,distance`.

## CORS

- `https://voyago.app`, `https://*.voyago.app`, mobile origins.
- Preflight cache: 86400.

## Request size limits

- Body: 100 KB default. Bulk media endpoint: 1 MB.
- File uploads (avatars): 5 MB, multipart, virus-scanned via ClamAV (V2; deferred at launch — only allow URL-based avatars).

## Versioning policy

- Additive changes (new fields, new endpoints) are non-breaking.
- Breaking changes get a new major (`/v2`).
- Sunset headers on deprecated endpoints: `Deprecation: Sun, 01 Jan 2027`, `Sunset: Sun, 01 Jul 2027`.

## Schema source of truth

All Zod schemas live in `packages/shared-types/src/contracts/<resource>.ts`. The API uses them; the mobile/web clients import them. There is no second source of truth.

```ts
// packages/shared-types/src/contracts/trip.ts
import { z } from 'zod'
export const TripCreateInput = z.object({ ... })
export type TripCreateInput = z.infer<typeof TripCreateInput>
export const TripDTO = z.object({ ... })
export type TripDTO = z.infer<typeof TripDTO>
```

## Postman / Insomnia collection

`docs/api/voyago-postman-collection.json` (generated by Claude Code in Phase 1) — kept in sync with this doc via a CI check.
