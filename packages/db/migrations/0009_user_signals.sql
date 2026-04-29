-- 0009_user_signals.sql
-- User preference signals for personalization engine

CREATE TYPE signal_type AS ENUM (
  'view',
  'save',
  'remove',
  'click',
  'book_started',
  'book_completed'
);

CREATE TABLE user_preference_signals (
  id          UUID    PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  place_id    UUID    REFERENCES places(id) ON DELETE SET NULL,
  category    TEXT,
  vibes       TEXT[]  NOT NULL DEFAULT '{}',
  signal_type signal_type NOT NULL,
  weight      NUMERIC(5,3) NOT NULL DEFAULT 1.0,
  trip_id     UUID    REFERENCES trips(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_usig_user         ON user_preference_signals(user_id);
CREATE INDEX idx_usig_user_created ON user_preference_signals(user_id, created_at DESC);
CREATE INDEX idx_usig_place        ON user_preference_signals(place_id) WHERE place_id IS NOT NULL;

ALTER TABLE user_preference_signals ENABLE ROW LEVEL SECURITY;
CREATE POLICY usig_self ON user_preference_signals FOR ALL USING (user_id = auth.uid());
