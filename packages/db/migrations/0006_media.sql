-- 0006_media.sql
-- media_assets: stores every reel/URL that a user attaches to a trip

CREATE TYPE media_source AS ENUM ('instagram', 'youtube', 'tiktok', 'manual');
CREATE TYPE media_status AS ENUM ('pending', 'fetched', 'extracting', 'enriched', 'failed');

CREATE TABLE media_assets (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id           UUID        NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  added_by          UUID        NOT NULL REFERENCES users(id),
  source            media_source NOT NULL,
  source_url        TEXT        NOT NULL,
  source_id         TEXT,                          -- platform's native ID (IG shortcode / YT video id)
  title             TEXT,
  caption           TEXT,
  thumbnail_url     TEXT,                          -- platform-hosted thumbnail (we never host)
  duration_seconds  SMALLINT,
  author_username   TEXT,
  raw_metadata      JSONB,                         -- full oEmbed / API response
  status            media_status NOT NULL DEFAULT 'pending',
  failure_reason    TEXT,
  retry_count       SMALLINT    NOT NULL DEFAULT 0,
  hash              TEXT,                          -- sha256(source_url) for dedup within trip
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (trip_id, hash)
);

CREATE INDEX idx_media_trip   ON media_assets(trip_id);
CREATE INDEX idx_media_status ON media_assets(status);

CREATE TRIGGER trg_media_updated
  BEFORE UPDATE ON media_assets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- RLS: access inherits from the parent trip (owner + accepted collaborators)
ALTER TABLE media_assets ENABLE ROW LEVEL SECURITY;

CREATE POLICY media_via_trip ON media_assets FOR ALL USING (
  EXISTS (
    SELECT 1 FROM trips t
    WHERE t.id = media_assets.trip_id
      AND (
        t.owner_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM trip_collaborators tc
          WHERE tc.trip_id = t.id
            AND tc.user_id = auth.uid()
            AND tc.accepted_at IS NOT NULL
        )
      )
  )
);
