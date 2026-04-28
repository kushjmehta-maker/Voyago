-- Enums
CREATE TYPE user_status AS ENUM ('active', 'suspended', 'deleted');
CREATE TYPE plan_tier   AS ENUM ('free', 'plus', 'pro');
CREATE TYPE otp_channel AS ENUM ('email', 'phone');

-- users
CREATE TABLE users (
  id                   UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  email                CITEXT      UNIQUE,
  phone                TEXT        UNIQUE,
  status               user_status NOT NULL DEFAULT 'active',
  plan                 plan_tier   NOT NULL DEFAULT 'free',
  plan_renews_at       TIMESTAMPTZ,
  trips_lifetime_count INTEGER     NOT NULL DEFAULT 0,
  is_admin             BOOLEAN     NOT NULL DEFAULT false,
  marketing_opt_in     BOOLEAN     NOT NULL DEFAULT false,
  last_seen_at         TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at           TIMESTAMPTZ
);

CREATE TRIGGER trg_users_updated
  BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX idx_users_phone ON users(phone) WHERE deleted_at IS NULL;
CREATE INDEX idx_users_email ON users(email) WHERE deleted_at IS NULL;

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
CREATE POLICY users_self_select ON users FOR SELECT USING (id = auth.uid());
CREATE POLICY users_self_update ON users FOR UPDATE USING (id = auth.uid());

-- user_profiles
CREATE TABLE user_profiles (
  user_id            UUID    PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  display_name       TEXT,
  avatar_url         TEXT,
  home_city          TEXT,
  preferred_currency CHAR(3)  NOT NULL DEFAULT 'INR',
  preferred_language CHAR(2)  NOT NULL DEFAULT 'en',
  device_locale      TEXT,
  timezone           TEXT     NOT NULL DEFAULT 'Asia/Kolkata',
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_uprofile_updated
  BEFORE UPDATE ON user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY uprofile_self ON user_profiles FOR ALL USING (user_id = auth.uid());

-- otp_attempts
CREATE TABLE otp_attempts (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  channel      otp_channel NOT NULL,
  destination  TEXT        NOT NULL,
  code_hash    TEXT        NOT NULL,
  attempts_left SMALLINT   NOT NULL DEFAULT 3,
  expires_at   TIMESTAMPTZ NOT NULL,
  consumed_at  TIMESTAMPTZ,
  ip           TEXT,
  user_agent   TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_otp_dest_active
  ON otp_attempts(destination)
  WHERE consumed_at IS NULL AND expires_at > now();

-- user_sessions
CREATE TABLE user_sessions (
  id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refresh_token_hash  TEXT        NOT NULL,
  device_id           TEXT,
  user_agent          TEXT,
  ip                  TEXT,
  expires_at          TIMESTAMPTZ NOT NULL,
  revoked_at          TIMESTAMPTZ,
  rotated_to          UUID        REFERENCES user_sessions(id),
  last_used_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_sessions_user_active
  ON user_sessions(user_id, expires_at) WHERE revoked_at IS NULL;
CREATE INDEX idx_sessions_refresh_hash
  ON user_sessions(refresh_token_hash);

ALTER TABLE user_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY sessions_self ON user_sessions FOR SELECT USING (user_id = auth.uid());
