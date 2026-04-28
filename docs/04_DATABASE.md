# 04 — Voyago Database

> Postgres on Supabase. Drizzle ORM. Source of truth for every table, index, foreign key, and RLS policy.

## Conventions

Every table has:

- `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
- `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`
- `deleted_at TIMESTAMPTZ` (NULL = not deleted) — only on tables that need soft delete; explicitly noted.

Naming: `snake_case` tables and columns. Plural table names. Foreign key columns named `<table>_id`.

Every foreign key declares an `ON DELETE` policy. Default is `RESTRICT` unless the row's lifecycle is parent-bound (then `CASCADE`). Soft delete cascades are emulated in app code, not DB.

Every `updated_at` is touched by a trigger (`set_updated_at`) — defined once globally:

```sql
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
```

RLS is **enabled** on every user-scoped table. Explicit policies for SELECT, INSERT, UPDATE, DELETE. Service-role bypass only for backend writes.

Migrations live in `packages/db/migrations/<timestamp>_<slug>.sql`. Drizzle generates them from schema in `packages/db/schema/`.

## Migration order (the spine)

```
0001_extensions.sql
0002_auth.sql                    -- users, user_profiles, otp_attempts, user_sessions
0003_idempotency.sql             -- idempotency_keys
0004_personalization.sql         -- personalization_profiles
0005_trips_core.sql              -- trips, trip_days, trip_items, trip_collaborators, trip_shares
0006_media.sql                   -- media_assets
0007_ai_extractions.sql          -- ai_extractions
0008_places.sql                  -- places, place_aliases, place_images, place_categories
0009_user_signals.sql            -- user_place_signals
0010_routing_cache.sql           -- routing_cache
0011_stays.sql                   -- stays, stay_offers, stay_rankings
0012_collaboration.sql           -- collaboration_sessions, trip_comments
0013_booking.sql                 -- affiliate_partners, affiliate_events, revenue_ledger
0014_notifications.sql           -- notifications, notification_preferences
0015_app_config.sql              -- app_config (runtime config + flags)
0016_audit_log.sql               -- audit_log (append-only)
```

After 0016, all subsequent migrations are feature-driven and append-only.

## 0001 — Extensions

```sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;          -- gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS citext;            -- case-insensitive emails
CREATE EXTENSION IF NOT EXISTS pg_trgm;           -- trigram search on places
CREATE EXTENSION IF NOT EXISTS postgis;           -- geo for places + routing
CREATE EXTENSION IF NOT EXISTS unaccent;          -- search normalization
```

## 0002 — Auth

### `users`

```sql
CREATE TYPE user_status AS ENUM ('active','suspended','deleted');
CREATE TYPE plan_tier AS ENUM ('free','plus','pro');

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email CITEXT UNIQUE,
  phone TEXT UNIQUE,                       -- E.164 format, +91XXXXXXXXXX
  status user_status NOT NULL DEFAULT 'active',
  plan plan_tier NOT NULL DEFAULT 'free',
  plan_renews_at TIMESTAMPTZ,
  trips_lifetime_count INTEGER NOT NULL DEFAULT 0, -- enforced by trip-service on every create
  is_admin BOOLEAN NOT NULL DEFAULT false,
  marketing_opt_in BOOLEAN NOT NULL DEFAULT false,
  last_seen_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);
CREATE TRIGGER trg_users_updated BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX idx_users_phone ON users(phone) WHERE deleted_at IS NULL;
CREATE INDEX idx_users_email ON users(email) WHERE deleted_at IS NULL;

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
CREATE POLICY users_self_select ON users FOR SELECT USING (id = auth.uid());
CREATE POLICY users_self_update ON users FOR UPDATE USING (id = auth.uid());
```

### `user_profiles`

Profile data we don't need on every request.

```sql
CREATE TABLE user_profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  display_name TEXT,
  avatar_url TEXT,
  home_city TEXT,
  preferred_currency CHAR(3) NOT NULL DEFAULT 'INR',
  preferred_language CHAR(2) NOT NULL DEFAULT 'en',
  device_locale TEXT,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TRIGGER trg_uprofile_updated BEFORE UPDATE ON user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY uprofile_self ON user_profiles FOR ALL USING (user_id = auth.uid());
```

### `otp_attempts`

```sql
CREATE TYPE otp_channel AS ENUM ('email','phone');

CREATE TABLE otp_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel otp_channel NOT NULL,
  destination TEXT NOT NULL,        -- email or phone
  code_hash TEXT NOT NULL,          -- bcrypt hash
  attempts_left SMALLINT NOT NULL DEFAULT 3,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  ip INET,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_otp_dest_active
  ON otp_attempts(destination)
  WHERE consumed_at IS NULL AND expires_at > now();
```

OTP rate limit: at most 5 attempts per phone/email in 1 hour, enforced by service.

### `user_sessions`

```sql
CREATE TABLE user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refresh_token_hash TEXT NOT NULL,         -- never store plaintext
  device_id TEXT,
  user_agent TEXT,
  ip INET,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  rotated_to UUID REFERENCES user_sessions(id),   -- chain of rotations
  last_used_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_sessions_user_active
  ON user_sessions(user_id, expires_at) WHERE revoked_at IS NULL;
CREATE INDEX idx_sessions_refresh_hash ON user_sessions(refresh_token_hash);

ALTER TABLE user_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY sessions_self ON user_sessions FOR SELECT USING (user_id = auth.uid());
```

## 0003 — Idempotency

```sql
CREATE TABLE idempotency_keys (
  key TEXT PRIMARY KEY,                      -- "<userId>:<route>:<clientKey>"
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  route TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  response_status SMALLINT,
  response_body JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + interval '24 hours'
);
CREATE INDEX idx_idem_expires ON idempotency_keys(expires_at);
```

Cron: delete expired rows hourly.

## 0004 — Personalization

```sql
CREATE TYPE travel_pace AS ENUM ('relaxed','balanced','packed');
CREATE TYPE budget_tier AS ENUM ('backpacker','comfortable','premium','luxury');

CREATE TABLE personalization_profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  vibes TEXT[] NOT NULL DEFAULT '{}',         -- e.g. ['nature','food']
  default_pace travel_pace NOT NULL DEFAULT 'balanced',
  default_budget budget_tier NOT NULL DEFAULT 'comfortable',
  global_signal_count INTEGER NOT NULL DEFAULT 0,
  weights_override JSONB,                     -- per-user override of ranking weights
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TRIGGER trg_pprofile_updated BEFORE UPDATE ON personalization_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE personalization_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY pprofile_self ON personalization_profiles FOR ALL USING (user_id = auth.uid());
```

## 0005 — Trips Core

### `trips`

```sql
CREATE TYPE trip_state AS ENUM
  ('draft','processing','ready','editing','optimizing','locked','archived','failed');

CREATE TABLE trips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'Untitled trip',
  destination TEXT,                 -- free-text or normalized name
  destination_geo GEOGRAPHY(POINT,4326),
  start_date DATE,
  end_date DATE,
  pace travel_pace NOT NULL DEFAULT 'balanced',
  vibes TEXT[] NOT NULL DEFAULT '{}',
  budget_tier budget_tier NOT NULL DEFAULT 'comfortable',
  state trip_state NOT NULL DEFAULT 'draft',
  state_changed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  cover_image_url TEXT,
  share_slug TEXT UNIQUE,
  is_public BOOLEAN NOT NULL DEFAULT false,
  total_items INTEGER NOT NULL DEFAULT 0,
  total_reels INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ,
  CHECK (start_date IS NULL OR end_date IS NULL OR end_date >= start_date)
);
CREATE TRIGGER trg_trips_updated BEFORE UPDATE ON trips
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX idx_trips_owner_active ON trips(owner_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_trips_state ON trips(state) WHERE deleted_at IS NULL;
CREATE INDEX idx_trips_share_slug ON trips(share_slug) WHERE share_slug IS NOT NULL;
CREATE INDEX idx_trips_dest_geo ON trips USING gist(destination_geo);

ALTER TABLE trips ENABLE ROW LEVEL SECURITY;
CREATE POLICY trips_owner_or_collab_select ON trips FOR SELECT
  USING (
    owner_id = auth.uid()
    OR EXISTS (SELECT 1 FROM trip_collaborators tc
               WHERE tc.trip_id = trips.id AND tc.user_id = auth.uid()
               AND tc.accepted_at IS NOT NULL)
    OR (is_public = true AND share_slug IS NOT NULL)
  );
CREATE POLICY trips_owner_mutate ON trips FOR ALL USING (owner_id = auth.uid());
```

### `trip_days`

```sql
CREATE TABLE trip_days (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  day_index SMALLINT NOT NULL,            -- 0-based, day 1 = 0
  the_date DATE,                          -- materialized for queries
  cluster_id TEXT,                        -- which geographic cluster this day is in
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (trip_id, day_index)
);
CREATE INDEX idx_trip_days_trip ON trip_days(trip_id);
CREATE TRIGGER trg_tripdays_updated BEFORE UPDATE ON trip_days
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE trip_days ENABLE ROW LEVEL SECURITY;
CREATE POLICY trip_days_via_trip ON trip_days FOR ALL USING (
  EXISTS (SELECT 1 FROM trips t WHERE t.id = trip_days.trip_id AND
    (t.owner_id = auth.uid() OR EXISTS (
      SELECT 1 FROM trip_collaborators tc
      WHERE tc.trip_id = t.id AND tc.user_id = auth.uid() AND tc.accepted_at IS NOT NULL
    ))
  )
);
```

### `trip_items`

```sql
CREATE TYPE trip_item_kind AS ENUM
  ('place','meal','stay','transit','note','custom');

CREATE TABLE trip_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  day_id UUID REFERENCES trip_days(id) ON DELETE SET NULL,
  kind trip_item_kind NOT NULL,
  position INTEGER NOT NULL,            -- ordering within a day; allow gaps
  place_id UUID REFERENCES places(id),  -- nullable for non-place items
  stay_id UUID REFERENCES stays(id),    -- nullable
  source_media_id UUID REFERENCES media_assets(id),
  title TEXT NOT NULL,
  start_at TIME,                        -- local time; date is from trip_days
  end_at TIME,
  duration_minutes SMALLINT,
  travel_minutes_to_next SMALLINT,      -- denormalized from routing
  travel_mode TEXT,                     -- "drive","walk","scooter","public"
  pinned BOOLEAN NOT NULL DEFAULT false, -- user said "must do"
  ai_score NUMERIC(5,4),                -- personalization score that landed it here
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (kind <> 'place' OR place_id IS NOT NULL),
  CHECK (kind <> 'stay' OR stay_id IS NOT NULL)
);
CREATE INDEX idx_titems_trip_day_pos ON trip_items(trip_id, day_id, position);
CREATE INDEX idx_titems_place ON trip_items(place_id) WHERE place_id IS NOT NULL;
CREATE TRIGGER trg_titems_updated BEFORE UPDATE ON trip_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE trip_items ENABLE ROW LEVEL SECURITY;
-- same policy shape as trip_days
```

### `trip_collaborators`

```sql
CREATE TYPE collab_role AS ENUM ('viewer','editor','owner');

CREATE TABLE trip_collaborators (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  invited_email CITEXT,                  -- nullable; for pending invites where user doesn't exist
  role collab_role NOT NULL DEFAULT 'editor',
  invited_by UUID NOT NULL REFERENCES users(id),
  invite_token TEXT UNIQUE,
  invited_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  accepted_at TIMESTAMPTZ,
  CHECK (user_id IS NOT NULL OR invited_email IS NOT NULL),
  UNIQUE (trip_id, user_id),
  UNIQUE (trip_id, invited_email)
);
CREATE INDEX idx_collab_trip ON trip_collaborators(trip_id);
CREATE INDEX idx_collab_user ON trip_collaborators(user_id) WHERE user_id IS NOT NULL;
```

### `trip_shares`

Public read-only share links.

```sql
CREATE TABLE trip_shares (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  slug TEXT NOT NULL UNIQUE,
  views INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ,
  created_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

## 0006 — Media

```sql
CREATE TYPE media_source AS ENUM ('instagram','youtube','tiktok','manual');
CREATE TYPE media_status AS ENUM ('pending','fetched','extracting','enriched','failed');

CREATE TABLE media_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  added_by UUID NOT NULL REFERENCES users(id),
  source media_source NOT NULL,
  source_url TEXT NOT NULL,
  source_id TEXT,                              -- platform's ID, e.g. IG shortcode, YT video id
  title TEXT,
  caption TEXT,
  thumbnail_url TEXT,                          -- the platform-hosted thumbnail
  duration_seconds SMALLINT,
  author_username TEXT,
  raw_metadata JSONB,                          -- whole oEmbed / API response
  status media_status NOT NULL DEFAULT 'pending',
  failure_reason TEXT,
  retry_count SMALLINT NOT NULL DEFAULT 0,
  hash TEXT,                                   -- sha256(source_url) for dedup within trip
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (trip_id, hash)
);
CREATE INDEX idx_media_trip ON media_assets(trip_id);
CREATE INDEX idx_media_status ON media_assets(status);
CREATE TRIGGER trg_media_updated BEFORE UPDATE ON media_assets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE media_assets ENABLE ROW LEVEL SECURITY;
CREATE POLICY media_via_trip ON media_assets FOR ALL USING (
  EXISTS (SELECT 1 FROM trips t WHERE t.id = media_assets.trip_id AND
    (t.owner_id = auth.uid() OR EXISTS (
      SELECT 1 FROM trip_collaborators tc
      WHERE tc.trip_id = t.id AND tc.user_id = auth.uid() AND tc.accepted_at IS NOT NULL
    ))
  )
);
```

## 0007 — AI Extractions

```sql
CREATE TYPE extraction_status AS ENUM ('pending','running','succeeded','partial','failed');

CREATE TABLE ai_extractions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  media_id UUID NOT NULL REFERENCES media_assets(id) ON DELETE CASCADE,
  status extraction_status NOT NULL DEFAULT 'pending',
  model_version TEXT NOT NULL,                 -- e.g. "claude-sonnet-4-6/extractor-v3"
  attempt INTEGER NOT NULL DEFAULT 1,
  input_hash TEXT,                             -- sha256 of the inputs we sent for caching
  candidates JSONB NOT NULL DEFAULT '[]',      -- [{name, lat, lng, confidence, reason, category}]
  text_evidence JSONB,                         -- {ocr: [...], caption: "...", landmarks: [...]}
  vibe_signals JSONB,                          -- {nature: 0.6, food: 0.2, ...}
  cost_usd NUMERIC(10,4),
  duration_ms INTEGER,
  failed_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_extractions_media ON ai_extractions(media_id);
CREATE INDEX idx_extractions_input_hash ON ai_extractions(input_hash);
CREATE TRIGGER trg_ext_updated BEFORE UPDATE ON ai_extractions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
```

Extraction caching: if the same `input_hash` exists with a `succeeded` row, reuse instead of re-extracting.

## 0008 — Places

### `places`

```sql
CREATE TABLE places (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  google_place_id TEXT UNIQUE,                 -- canonical identifier when available
  osm_id TEXT,                                 -- OpenStreetMap fallback
  name TEXT NOT NULL,
  short_description TEXT,
  geo GEOGRAPHY(POINT,4326) NOT NULL,
  address TEXT,
  city TEXT,
  region TEXT,
  country CHAR(2),
  primary_category TEXT NOT NULL,              -- e.g. "viewpoint","cafe","temple","beach"
  categories TEXT[] NOT NULL DEFAULT '{}',
  vibe_tags TEXT[] NOT NULL DEFAULT '{}',      -- denormalized vibe match: nature, food, etc.
  popularity NUMERIC(5,4) NOT NULL DEFAULT 0,  -- 0..1, computed by background job
  rating_avg NUMERIC(2,1),                     -- 0..5
  rating_count INTEGER,
  price_tier SMALLINT,                          -- 0..4 (Google PriceLevel)
  opening_hours JSONB,                          -- structured by day
  duration_minutes_typical SMALLINT,            -- typical visit duration
  enriched_at TIMESTAMPTZ,
  enrichment_source TEXT,                       -- 'google','osm','manual'
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);
CREATE INDEX idx_places_geo ON places USING gist(geo);
CREATE INDEX idx_places_name_trgm ON places USING gin(name gin_trgm_ops);
CREATE INDEX idx_places_city ON places(city);
CREATE INDEX idx_places_categories ON places USING gin(categories);
CREATE TRIGGER trg_places_updated BEFORE UPDATE ON places
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- places are public; reads allowed without auth
ALTER TABLE places ENABLE ROW LEVEL SECURITY;
CREATE POLICY places_read_all ON places FOR SELECT USING (true);
-- mutations only via service role
```

### `place_aliases`

User-language and OCR-text variants we observed.

```sql
CREATE TABLE place_aliases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  place_id UUID NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  alias TEXT NOT NULL,
  source TEXT NOT NULL,                       -- 'ocr','caption','user'
  observed_count INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (place_id, alias)
);
CREATE INDEX idx_place_aliases_alias_trgm ON place_aliases USING gin(alias gin_trgm_ops);
```

### `place_images`

```sql
CREATE TABLE place_images (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  place_id UUID NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  source TEXT NOT NULL,                        -- 'google','user','reel-frame'
  attribution TEXT,
  width SMALLINT,
  height SMALLINT,
  is_primary BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_pimg_place ON place_images(place_id);
```

### `place_categories`

```sql
CREATE TABLE place_categories (
  slug TEXT PRIMARY KEY,                       -- e.g. "viewpoint"
  display_name TEXT NOT NULL,
  parent_slug TEXT REFERENCES place_categories(slug),
  vibe_alignment JSONB NOT NULL DEFAULT '{}',  -- {"nature":0.9,"food":0.0,...}
  default_duration_minutes SMALLINT
);
```

Seed:
```sql
INSERT INTO place_categories (slug, display_name, vibe_alignment, default_duration_minutes) VALUES
  ('viewpoint','Viewpoint','{"nature":0.9,"adventure":0.4}'::jsonb, 45),
  ('beach','Beach','{"nature":0.6,"leisure":0.9}'::jsonb, 120),
  ('cafe','Café','{"food":1.0,"leisure":0.6}'::jsonb, 60),
  ('restaurant','Restaurant','{"food":1.0}'::jsonb, 75),
  ('temple','Temple','{"monuments":1.0,"spiritual":0.9}'::jsonb, 45),
  ('museum','Museum','{"monuments":0.8}'::jsonb, 90),
  ('hike','Hike / Trek','{"nature":0.9,"adventure":1.0}'::jsonb, 240),
  ('waterfall','Waterfall','{"nature":1.0}'::jsonb, 90),
  ('nightclub','Nightclub','{"nightlife":1.0}'::jsonb, 180),
  ('bar','Bar','{"nightlife":0.9,"food":0.5}'::jsonb, 90),
  ('market','Market','{"leisure":0.6,"food":0.5}'::jsonb, 60),
  ('fort','Fort','{"monuments":1.0,"adventure":0.4}'::jsonb, 90),
  ('park','Park','{"nature":0.8,"leisure":0.7}'::jsonb, 60);
```

## 0009 — User Place Signals

```sql
CREATE TYPE signal_type AS ENUM
  ('saved','removed','visited','rated_up','rated_down','clicked','book_clicked','book_completed');

CREATE TABLE user_place_signals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  place_id UUID NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  trip_id UUID REFERENCES trips(id) ON DELETE SET NULL,
  signal signal_type NOT NULL,
  weight NUMERIC(4,3) NOT NULL DEFAULT 1.0,    -- can decay or amplify over time
  context JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_signals_user_place ON user_place_signals(user_id, place_id);
CREATE INDEX idx_signals_user_recent ON user_place_signals(user_id, created_at DESC);
```

## 0010 — Routing Cache

```sql
CREATE TABLE routing_cache (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  origin_geohash TEXT NOT NULL,                -- 7-char geohash of origin
  dest_geohash TEXT NOT NULL,
  mode TEXT NOT NULL,                          -- 'drive','walk','scooter','transit'
  duration_seconds INTEGER NOT NULL,
  distance_meters INTEGER NOT NULL,
  source TEXT NOT NULL,                        -- 'mapbox','google'
  computed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + interval '14 days',
  UNIQUE (origin_geohash, dest_geohash, mode, source)
);
CREATE INDEX idx_routing_lookup ON routing_cache(origin_geohash, dest_geohash, mode);
```

## 0011 — Stays

### `stays`

```sql
CREATE TABLE stays (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id TEXT NOT NULL,                   -- partner's stay id
  partner_slug TEXT NOT NULL,                  -- 'booking','mmt','agoda'
  name TEXT NOT NULL,
  description TEXT,
  hero_image_url TEXT,
  geo GEOGRAPHY(POINT,4326) NOT NULL,
  city TEXT,
  region TEXT,
  country CHAR(2),
  rating NUMERIC(2,1),
  review_count INTEGER,
  price_tier SMALLINT,
  amenities TEXT[] NOT NULL DEFAULT '{}',
  property_type TEXT,                          -- hotel,hostel,villa,resort,bnb
  vibe_tags TEXT[] NOT NULL DEFAULT '{}',
  raw JSONB,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (partner_slug, external_id)
);
CREATE INDEX idx_stays_geo ON stays USING gist(geo);
CREATE INDEX idx_stays_city ON stays(city);
```

### `stay_offers`

Live pricing snapshots tied to a date range and a query.

```sql
CREATE TABLE stay_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  stay_id UUID NOT NULL REFERENCES stays(id) ON DELETE CASCADE,
  check_in DATE NOT NULL,
  check_out DATE NOT NULL,
  guests SMALLINT NOT NULL DEFAULT 2,
  currency CHAR(3) NOT NULL,
  total_price NUMERIC(10,2) NOT NULL,
  per_night_price NUMERIC(10,2) NOT NULL,
  partner_slug TEXT NOT NULL,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + interval '6 hours'
);
CREATE INDEX idx_offers_stay_dates ON stay_offers(stay_id, check_in, check_out);
```

### `stay_rankings`

Per-trip ranked recommendations cached.

```sql
CREATE TABLE stay_rankings (
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  stay_id UUID NOT NULL REFERENCES stays(id) ON DELETE CASCADE,
  rank SMALLINT NOT NULL,
  score NUMERIC(6,4) NOT NULL,
  reasons JSONB NOT NULL DEFAULT '[]',          -- [{"label":"near 4 of your places","weight":0.4}]
  computed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (trip_id, stay_id)
);
CREATE INDEX idx_stay_rankings_trip ON stay_rankings(trip_id, rank);
```

## 0012 — Collaboration

### `collaboration_sessions`

```sql
CREATE TABLE collaboration_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  cursor JSONB,
  ended_at TIMESTAMPTZ
);
CREATE INDEX idx_collab_sessions_trip_active
  ON collaboration_sessions(trip_id) WHERE ended_at IS NULL;
```

### `trip_comments`

```sql
CREATE TABLE trip_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  item_id UUID REFERENCES trip_items(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  resolved_at TIMESTAMPTZ,
  parent_id UUID REFERENCES trip_comments(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_comments_trip ON trip_comments(trip_id);
CREATE INDEX idx_comments_item ON trip_comments(item_id);
```

## 0013 — Booking & Affiliate

### `affiliate_partners`

```sql
CREATE TABLE affiliate_partners (
  slug TEXT PRIMARY KEY,                        -- 'booking','mmt','agoda','gyg'
  display_name TEXT NOT NULL,
  category TEXT NOT NULL,                       -- 'stay','activity','flight'
  base_url TEXT NOT NULL,
  affiliate_param_template TEXT NOT NULL,       -- '?aid={tag}&label={tracking}'
  commission_rate NUMERIC(4,3) NOT NULL,        -- 0.06 = 6%
  attribution_window_days SMALLINT NOT NULL DEFAULT 30,
  is_active BOOLEAN NOT NULL DEFAULT true
);

INSERT INTO affiliate_partners VALUES
  ('booking','Booking.com','stay','https://www.booking.com/searchresults.html','?aid={tag}&label={tracking}',0.04,30,true),
  ('mmt','MakeMyTrip','stay','https://www.makemytrip.com/hotels/','?affid={tag}&clickref={tracking}',0.05,30,true),
  ('agoda','Agoda','stay','https://www.agoda.com/','?cid={tag}&tag={tracking}',0.05,30,true),
  ('gyg','GetYourGuide','activity','https://www.getyourguide.com/','?partner_id={tag}&visitor-id={tracking}',0.08,30,true),
  ('headout','Headout','activity','https://www.headout.com/','?utm_source={tag}&utm_medium=affiliate&clickid={tracking}',0.10,30,true);
```

### `affiliate_events`

```sql
CREATE TYPE affiliate_event_type AS ENUM
  ('impression','click','conversion','refund');

CREATE TABLE affiliate_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type affiliate_event_type NOT NULL,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  trip_id UUID REFERENCES trips(id) ON DELETE SET NULL,
  stay_id UUID REFERENCES stays(id) ON DELETE SET NULL,
  partner_slug TEXT NOT NULL REFERENCES affiliate_partners(slug),
  tracking_id TEXT NOT NULL,                    -- our outbound clickref
  external_booking_id TEXT,                     -- partner's booking id, on conversion
  amount_local NUMERIC(12,2),
  amount_currency CHAR(3),
  amount_inr NUMERIC(12,2),                     -- normalized
  commission_inr NUMERIC(12,2),
  ip INET,
  user_agent TEXT,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  raw JSONB
);
CREATE INDEX idx_aff_user_time ON affiliate_events(user_id, occurred_at DESC);
CREATE INDEX idx_aff_tracking ON affiliate_events(tracking_id);
CREATE INDEX idx_aff_type_time ON affiliate_events(type, occurred_at);
```

### `revenue_ledger`

```sql
CREATE TABLE revenue_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_slug TEXT NOT NULL,
  period_month DATE NOT NULL,                   -- first day of month
  reported_amount_inr NUMERIC(12,2) NOT NULL,   -- what partner reports
  computed_amount_inr NUMERIC(12,2) NOT NULL,   -- what we computed from events
  variance_inr NUMERIC(12,2) GENERATED ALWAYS AS (reported_amount_inr - computed_amount_inr) STORED,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_ledger_partner_month ON revenue_ledger(partner_slug, period_month);
```

## 0014 — Notifications

```sql
CREATE TYPE notification_channel AS ENUM ('push','email','sms','inbox');
CREATE TYPE notification_status AS ENUM ('queued','sent','failed','read');

CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel notification_channel NOT NULL,
  template_slug TEXT NOT NULL,
  payload JSONB NOT NULL,
  status notification_status NOT NULL DEFAULT 'queued',
  related_trip_id UUID REFERENCES trips(id) ON DELETE SET NULL,
  related_event_id UUID,
  sent_at TIMESTAMPTZ,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_notif_user_inbox ON notifications(user_id, created_at DESC)
  WHERE channel = 'inbox';

ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY notif_self ON notifications FOR ALL USING (user_id = auth.uid());

CREATE TABLE notification_preferences (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  push_trip BOOLEAN NOT NULL DEFAULT true,
  push_collab BOOLEAN NOT NULL DEFAULT true,
  push_booking BOOLEAN NOT NULL DEFAULT true,
  push_system BOOLEAN NOT NULL DEFAULT true,
  email_trip BOOLEAN NOT NULL DEFAULT false,
  email_collab BOOLEAN NOT NULL DEFAULT true,
  email_marketing BOOLEAN NOT NULL DEFAULT false,
  expo_push_token TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE notification_preferences ENABLE ROW LEVEL SECURITY;
CREATE POLICY notifprefs_self ON notification_preferences FOR ALL USING (user_id = auth.uid());
```

## 0015 — App Config (runtime)

```sql
CREATE TABLE app_config (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  description TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by UUID REFERENCES users(id)
);

INSERT INTO app_config(key, value, description) VALUES
  ('personalization.weights',
   '{"affinity":0.35,"reelFreq":0.25,"popularity":0.20,"distancePenalty":0.15,"freshness":0.05}'::jsonb,
   'Ranking formula weights for itinerary generation'),
  ('free.maxTripsLifetime', '3'::jsonb, 'Free tier trip cap'),
  ('free.maxReelsPerTrip', '15'::jsonb, 'Free tier reels-per-trip cap'),
  ('plus.priceInrMonthly', '299'::jsonb, ''),
  ('plus.priceInrYearly',  '2499'::jsonb, ''),
  ('flags.realtimeCollab', 'true'::jsonb, 'Enable real-time collab UI'),
  ('flags.flightLinkout', 'false'::jsonb, 'Show flight linkout cards (V2)');
```

## 0016 — Audit Log

```sql
CREATE TABLE audit_log (
  id BIGSERIAL PRIMARY KEY,
  actor_user_id UUID,
  actor_kind TEXT NOT NULL,                     -- 'user','admin','system','webhook'
  action TEXT NOT NULL,                         -- 'trip.create','plan.upgrade'
  target_kind TEXT,
  target_id UUID,
  details JSONB,
  ip INET,
  user_agent TEXT,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_actor_time ON audit_log(actor_user_id, occurred_at DESC);
CREATE INDEX idx_audit_target ON audit_log(target_kind, target_id);
```

## RLS quick reference

| Table | Read | Write |
|---|---|---|
| users | self only | self update only |
| user_profiles | self | self |
| user_sessions | self | service-role only |
| trips | owner OR accepted collaborator OR public-share | owner only |
| trip_days, trip_items | inherits trip access | inherits trip access (editor role) |
| trip_collaborators | inherits trip read | owner only |
| media_assets | inherits trip access | inherits trip editor |
| ai_extractions | service-role only (read via API) | service-role |
| places | public read | service-role |
| place_aliases, place_images | public read | service-role |
| user_place_signals | self | self + service-role |
| stays, stay_offers, stay_rankings | public read | service-role |
| collaboration_sessions, trip_comments | trip access | trip editor |
| affiliate_events, revenue_ledger | service-role + admin | service-role |
| notifications, notification_preferences | self | self + service-role |
| app_config | service-role + admin | admin only |
| audit_log | service-role + admin | service-role |

## Indexes — the ones that matter

We add these now, not later, because they're cheap before scale.

- `idx_trips_owner_active` — Trips list query.
- `idx_titems_trip_day_pos` — every trip detail view hits this.
- `idx_places_geo` (GiST) — geo queries.
- `idx_places_name_trgm` (trigram GIN) — place search.
- `idx_routing_lookup` — every routing call.
- `idx_aff_tracking` — webhook conversion lookups.
- `idx_signals_user_recent` — personalization queries.

## Seed data (dev + prod)

`packages/db/seed/` contains:
- `place_categories.sql` (above).
- `affiliate_partners.sql` (above).
- `app_config.sql` (above).

Optional dev-only:
- `dev_user.sql` — one demo user (`demo@voyago.app`, no real PII).
- `dev_places.sql` — 50 well-known Indian places (Goa beaches, Manali viewpoints, etc.) for empty-catalog development.

## Backups & retention

- Supabase daily automated backups (7-day rolling, included).
- Weekly logical dump to S3 (Voyago-owned), retained 90 days. Set up via `pg_dump` on a Railway cron.
- PII deletion respects DPDP: see `10_LEGAL_COMPLIANCE.md` for the "delete my account" flow.

## Performance tuning notes

- `pg_stat_statements` ON (Supabase default).
- Slow query log: anything > 500ms.
- Vacuum + analyze: rely on autovacuum; bump frequency on `affiliate_events` and `audit_log` (high write).
- Partition `affiliate_events` and `audit_log` by month when row count > 10M (probably year 2).

## Migration safety rules

- Append-only. Never edit a merged migration.
- Backfills as separate migrations, idempotent.
- Add NOT NULL columns in two steps: add nullable, backfill, then ALTER to NOT NULL.
- Drop columns only after the code that reads them is gone for at least one full release cycle.
- Schema changes that lock long get a `SET lock_timeout = '5s'` preamble and an explicit retry plan.

## Future tables (referenced, not built day 1)

- `expense_entries` — Voyago Pro group cost split.
- `creator_pages` — white-label landing pages.
- `tourism_partnerships` — verified DMOs.
- `ai_eval_runs` — for offline evaluation of extractor prompts.

These get migrations in their respective phases.
