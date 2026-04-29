-- 0010_routing_cache.sql
CREATE TABLE routing_cache (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  origin_lat    DOUBLE PRECISION NOT NULL,
  origin_lng    DOUBLE PRECISION NOT NULL,
  dest_lat      DOUBLE PRECISION NOT NULL,
  dest_lng      DOUBLE PRECISION NOT NULL,
  mode          TEXT NOT NULL,
  duration_s    INTEGER NOT NULL,
  distance_m    INTEGER NOT NULL,
  provider      TEXT NOT NULL DEFAULT 'mapbox',
  computed_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at    TIMESTAMPTZ NOT NULL,
  UNIQUE (origin_lat, origin_lng, dest_lat, dest_lng, mode)
);
CREATE INDEX idx_rcache_lookup ON routing_cache(origin_lat, origin_lng, dest_lat, dest_lng, mode);
