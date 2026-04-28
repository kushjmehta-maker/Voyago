-- Idempotency key store
CREATE TABLE idempotency_keys (
  key             TEXT        PRIMARY KEY,
  user_id         UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  route           TEXT        NOT NULL,
  request_hash    TEXT        NOT NULL,
  response_status SMALLINT,
  response_body   JSONB,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at      TIMESTAMPTZ NOT NULL DEFAULT now() + INTERVAL '24 hours'
);

CREATE INDEX idx_idem_expires ON idempotency_keys(expires_at);
