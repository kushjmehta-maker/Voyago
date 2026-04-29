-- Booking revenue ledger + webhook log
CREATE TABLE booking_webhooks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  partner TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL,
  processed_at TIMESTAMPTZ,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE revenue_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  period TEXT NOT NULL,                         -- 'YYYY-MM'
  partner TEXT NOT NULL,
  gross_inr INTEGER NOT NULL DEFAULT 0,
  commission_inr INTEGER NOT NULL DEFAULT 0,
  conversions INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  impressions INTEGER NOT NULL DEFAULT 0,
  variance_note TEXT,
  closed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (period, partner)
);

CREATE INDEX booking_webhooks_partner_idx ON booking_webhooks(partner, created_at DESC);
CREATE INDEX revenue_ledger_period_idx ON revenue_ledger(period DESC);
