-- Collaboration: Phase 11
-- trip_collaborators already exists from 0005_trips_core; extend it here.
-- item_comments is new.

-- invite_status enum -------------------------------------------------------
CREATE TYPE invite_status AS ENUM ('pending', 'accepted', 'declined', 'expired');

-- Extend trip_collaborators with Phase 11 columns --------------------------
ALTER TABLE trip_collaborators
  ADD COLUMN IF NOT EXISTS invite_email   TEXT,
  ADD COLUMN IF NOT EXISTS status         invite_status NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at     TIMESTAMPTZ NOT NULL DEFAULT now();

-- Make invited_by nullable (SET NULL on collaborator delete)
ALTER TABLE trip_collaborators
  ALTER COLUMN invited_by DROP NOT NULL;

-- Backfill created_at from invited_at for existing rows
UPDATE trip_collaborators SET created_at = invited_at;

-- Additional indexes -------------------------------------------------------
CREATE INDEX IF NOT EXISTS trip_collaborators_trip_idx
  ON trip_collaborators(trip_id);

CREATE INDEX IF NOT EXISTS trip_collaborators_user_idx
  ON trip_collaborators(user_id);

CREATE INDEX IF NOT EXISTS trip_collaborators_invite_token_idx
  ON trip_collaborators(invite_token)
  WHERE invite_token IS NOT NULL;

-- item_comments ------------------------------------------------------------
CREATE TABLE item_comments (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_item_id UUID        NOT NULL,
  trip_id      UUID        NOT NULL REFERENCES trips(id)  ON DELETE CASCADE,
  user_id      UUID        NOT NULL REFERENCES users(id)  ON DELETE CASCADE,
  body         TEXT        NOT NULL,
  resolved_at  TIMESTAMPTZ,
  resolved_by  UUID        REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX item_comments_item_idx ON item_comments(trip_item_id);
CREATE INDEX item_comments_trip_idx ON item_comments(trip_id, created_at DESC);
