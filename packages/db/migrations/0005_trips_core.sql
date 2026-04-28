-- 0005_trips_core.sql

CREATE TYPE trip_state AS ENUM
  ('draft', 'processing', 'ready', 'editing', 'optimizing', 'locked', 'archived', 'failed');

CREATE TYPE trip_item_kind AS ENUM
  ('place', 'meal', 'stay', 'transit', 'note', 'custom');

CREATE TYPE collab_role AS ENUM ('viewer', 'editor', 'owner');

-- trips -----------------------------------------------------------------------

CREATE TABLE trips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'Untitled trip',
  destination TEXT,
  destination_geo GEOGRAPHY(POINT, 4326),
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
    OR EXISTS (
      SELECT 1 FROM trip_collaborators tc
      WHERE tc.trip_id = trips.id AND tc.user_id = auth.uid()
        AND tc.accepted_at IS NOT NULL
    )
    OR (is_public = true AND share_slug IS NOT NULL)
  );
CREATE POLICY trips_owner_mutate ON trips FOR ALL USING (owner_id = auth.uid());

-- trip_days -------------------------------------------------------------------

CREATE TABLE trip_days (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  day_index SMALLINT NOT NULL,
  the_date DATE,
  cluster_id TEXT,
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
  EXISTS (
    SELECT 1 FROM trips t WHERE t.id = trip_days.trip_id AND
      (t.owner_id = auth.uid() OR EXISTS (
        SELECT 1 FROM trip_collaborators tc
        WHERE tc.trip_id = t.id AND tc.user_id = auth.uid()
          AND tc.accepted_at IS NOT NULL
      ))
  )
);

-- trip_items ------------------------------------------------------------------

CREATE TABLE trip_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  day_id UUID REFERENCES trip_days(id) ON DELETE SET NULL,
  kind trip_item_kind NOT NULL,
  position INTEGER NOT NULL,
  -- place_id / stay_id / source_media_id: FK constraints added in later migrations
  place_id UUID,
  stay_id UUID,
  source_media_id UUID,
  title TEXT NOT NULL,
  start_at TIME,
  end_at TIME,
  duration_minutes SMALLINT,
  travel_minutes_to_next SMALLINT,
  travel_mode TEXT,
  pinned BOOLEAN NOT NULL DEFAULT false,
  ai_score NUMERIC(5, 4),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_titems_trip_day_pos ON trip_items(trip_id, day_id, position);
CREATE INDEX idx_titems_place ON trip_items(place_id) WHERE place_id IS NOT NULL;

CREATE TRIGGER trg_titems_updated BEFORE UPDATE ON trip_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE trip_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY trip_items_via_trip ON trip_items FOR ALL USING (
  EXISTS (
    SELECT 1 FROM trips t WHERE t.id = trip_items.trip_id AND
      (t.owner_id = auth.uid() OR EXISTS (
        SELECT 1 FROM trip_collaborators tc
        WHERE tc.trip_id = t.id AND tc.user_id = auth.uid()
          AND tc.accepted_at IS NOT NULL
      ))
  )
);

-- trip_collaborators ----------------------------------------------------------

CREATE TABLE trip_collaborators (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  invited_email CITEXT,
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

-- trip_shares -----------------------------------------------------------------

CREATE TABLE trip_shares (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  slug TEXT NOT NULL UNIQUE,
  views INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ,
  created_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
