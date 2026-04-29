-- Migration 0008: Places
-- Requires PostGIS (geography type) and pg_trgm (trigram search).
-- Both are available on Supabase; this migration also enables them for local dev.

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ---------------------------------------------------------------------------
-- place_categories — taxonomy reference table (no FK back to places)
-- ---------------------------------------------------------------------------

CREATE TABLE place_categories (
  slug                      TEXT PRIMARY KEY,
  display_name              TEXT NOT NULL,
  parent_slug               TEXT REFERENCES place_categories(slug),
  vibe_alignment            JSONB NOT NULL DEFAULT '{}',
  default_duration_minutes  SMALLINT
);

INSERT INTO place_categories (slug, display_name, vibe_alignment, default_duration_minutes) VALUES
  ('viewpoint',  'Viewpoint',    '{"nature":0.9,"adventure":0.4}'::jsonb,  45),
  ('beach',      'Beach',        '{"nature":0.6,"leisure":0.9}'::jsonb,   120),
  ('cafe',       'Café',         '{"food":1.0,"leisure":0.6}'::jsonb,      60),
  ('restaurant', 'Restaurant',   '{"food":1.0}'::jsonb,                    75),
  ('temple',     'Temple',       '{"monuments":1.0,"spiritual":0.9}'::jsonb, 45),
  ('museum',     'Museum',       '{"monuments":0.8}'::jsonb,               90),
  ('hike',       'Hike / Trek',  '{"nature":0.9,"adventure":1.0}'::jsonb, 240),
  ('waterfall',  'Waterfall',    '{"nature":1.0}'::jsonb,                  90),
  ('nightclub',  'Nightclub',    '{"nightlife":1.0}'::jsonb,              180),
  ('bar',        'Bar',          '{"nightlife":0.9,"food":0.5}'::jsonb,    90),
  ('market',     'Market',       '{"leisure":0.6,"food":0.5}'::jsonb,      60),
  ('fort',       'Fort',         '{"monuments":1.0,"adventure":0.4}'::jsonb, 90),
  ('park',       'Park',         '{"nature":0.8,"leisure":0.7}'::jsonb,    60),
  ('hotel',      'Hotel',        '{"leisure":0.5}'::jsonb,                  0),
  ('hostel',     'Hostel',       '{"leisure":0.5}'::jsonb,                  0),
  ('neighborhood','Neighborhood', '{"leisure":0.4}'::jsonb,                  0),
  ('other',      'Other',        '{}'::jsonb,                               30);

-- ---------------------------------------------------------------------------
-- places — canonical place records
-- lat/lng are the Drizzle-managed columns; geo is computed and used for
-- spatial queries only.
-- ---------------------------------------------------------------------------

CREATE TABLE places (
  id                       UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  google_place_id          TEXT           UNIQUE,
  osm_id                   TEXT,
  name                     TEXT           NOT NULL,
  short_description        TEXT,
  lat                      DOUBLE PRECISION NOT NULL,
  lng                      DOUBLE PRECISION NOT NULL,
  -- Computed geography column for spatial indexing; do not insert directly.
  geo                      GEOGRAPHY(POINT, 4326)
                             GENERATED ALWAYS AS (
                               ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography
                             ) STORED,
  address                  TEXT,
  city                     TEXT,
  region                   TEXT,
  country                  CHAR(2),
  primary_category         TEXT           NOT NULL,
  categories               TEXT[]         NOT NULL DEFAULT '{}',
  vibe_tags                TEXT[]         NOT NULL DEFAULT '{}',
  popularity               NUMERIC(5,4)   NOT NULL DEFAULT 0,
  rating_avg               NUMERIC(2,1),
  rating_count             INTEGER,
  price_tier               SMALLINT,
  opening_hours            JSONB,
  duration_minutes_typical SMALLINT,
  enriched_at              TIMESTAMPTZ,
  enrichment_source        TEXT,
  created_at               TIMESTAMPTZ    NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ    NOT NULL DEFAULT now(),
  deleted_at               TIMESTAMPTZ
);

CREATE INDEX idx_places_geo       ON places USING gist(geo);
CREATE INDEX idx_places_name_trgm ON places USING gin(name gin_trgm_ops);
CREATE INDEX idx_places_city      ON places(city);
CREATE INDEX idx_places_categories ON places USING gin(categories);

CREATE TRIGGER trg_places_updated
  BEFORE UPDATE ON places
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Places are publicly readable; mutations are service-role only.
ALTER TABLE places ENABLE ROW LEVEL SECURITY;
CREATE POLICY places_read_all ON places FOR SELECT USING (true);

-- ---------------------------------------------------------------------------
-- place_aliases — alternate names observed in captions/OCR
-- ---------------------------------------------------------------------------

CREATE TABLE place_aliases (
  id             UUID    PRIMARY KEY DEFAULT gen_random_uuid(),
  place_id       UUID    NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  alias          TEXT    NOT NULL,
  source         TEXT    NOT NULL,  -- 'ocr' | 'caption' | 'user'
  observed_count INTEGER NOT NULL DEFAULT 1,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (place_id, alias)
);

CREATE INDEX idx_place_aliases_alias_trgm ON place_aliases USING gin(alias gin_trgm_ops);

ALTER TABLE place_aliases ENABLE ROW LEVEL SECURITY;
CREATE POLICY place_aliases_read_all ON place_aliases FOR SELECT USING (true);

-- ---------------------------------------------------------------------------
-- place_images — photos from Google / reel frames
-- ---------------------------------------------------------------------------

CREATE TABLE place_images (
  id          UUID     PRIMARY KEY DEFAULT gen_random_uuid(),
  place_id    UUID     NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  url         TEXT     NOT NULL,
  source      TEXT     NOT NULL,  -- 'google' | 'user' | 'reel-frame'
  attribution TEXT,
  width       SMALLINT,
  height      SMALLINT,
  is_primary  BOOLEAN  NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_pimg_place ON place_images(place_id);

ALTER TABLE place_images ENABLE ROW LEVEL SECURITY;
CREATE POLICY place_images_read_all ON place_images FOR SELECT USING (true);
