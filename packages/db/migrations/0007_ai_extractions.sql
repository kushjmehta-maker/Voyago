-- Migration 0007: AI Extractions
-- Stores results of AI place-extraction runs per media asset.
-- No RLS — accessed via service-role only.

CREATE TYPE extraction_status AS ENUM ('pending', 'running', 'succeeded', 'partial', 'failed');

CREATE TABLE ai_extractions (
  id                UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  media_id          UUID          NOT NULL REFERENCES media_assets(id) ON DELETE CASCADE,
  status            extraction_status NOT NULL DEFAULT 'pending',
  model_version     TEXT          NOT NULL,
  attempt           INTEGER       NOT NULL DEFAULT 1,
  -- sha256 of the normalised input (caption+ocr+frames list) used for cache lookup
  input_hash        TEXT,
  -- JSON arrays matching the extractor.v3 output schema
  candidates        JSONB         NOT NULL DEFAULT '[]',
  text_evidence     JSONB,
  vibe_signals      JSONB,
  -- Observability
  cost_usd          NUMERIC(10,4),
  duration_ms       INTEGER,
  failed_reason     TEXT,
  created_at        TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE INDEX idx_ai_extractions_media_id  ON ai_extractions (media_id);
CREATE INDEX idx_ai_extractions_input_hash ON ai_extractions (input_hash) WHERE input_hash IS NOT NULL;
