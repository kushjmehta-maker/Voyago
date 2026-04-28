-- 0004_personalization.sql
-- Enums shared by personalization + trips

CREATE TYPE travel_pace AS ENUM ('relaxed', 'balanced', 'packed');
CREATE TYPE budget_tier AS ENUM ('backpacker', 'comfortable', 'premium', 'luxury');

CREATE TABLE personalization_profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  vibes TEXT[] NOT NULL DEFAULT '{}',
  default_pace travel_pace NOT NULL DEFAULT 'balanced',
  default_budget budget_tier NOT NULL DEFAULT 'comfortable',
  global_signal_count INTEGER NOT NULL DEFAULT 0,
  weights_override JSONB,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_pprofile_updated BEFORE UPDATE ON personalization_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE personalization_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY pprofile_self ON personalization_profiles FOR ALL USING (user_id = auth.uid());
