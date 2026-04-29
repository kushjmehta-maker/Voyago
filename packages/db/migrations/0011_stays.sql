-- Stays and affiliate events
CREATE TABLE stays (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  cluster_index INTEGER NOT NULL DEFAULT 0,
  partner TEXT NOT NULL,                      -- 'booking_com' | 'makemytrip' | 'agoda'
  partner_hotel_id TEXT NOT NULL,
  name TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  address TEXT,
  star_rating NUMERIC(2,1),
  review_score NUMERIC(3,1),
  review_count INTEGER NOT NULL DEFAULT 0,
  price_inr INTEGER,                          -- nightly price, INR
  currency TEXT NOT NULL DEFAULT 'INR',
  affiliate_url TEXT NOT NULL,
  thumbnail_url TEXT,
  vibe_tags TEXT[] NOT NULL DEFAULT '{}',
  rank_score NUMERIC(6,4) NOT NULL DEFAULT 0,
  rank_position INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX stays_trip_idx ON stays(trip_id, rank_position);

CREATE TABLE affiliate_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  trip_id UUID REFERENCES trips(id) ON DELETE SET NULL,
  stay_id UUID REFERENCES stays(id) ON DELETE SET NULL,
  partner TEXT NOT NULL,
  event_type TEXT NOT NULL,                   -- 'impression' | 'click' | 'conversion'
  tracking_id TEXT NOT NULL UNIQUE,           -- deterministic hash for dedup
  amount_inr INTEGER,                         -- only for conversion
  metadata JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX affiliate_events_user_idx ON affiliate_events(user_id, created_at DESC);
CREATE INDEX affiliate_events_trip_idx ON affiliate_events(trip_id);
