-- Pre-aggregated hourly rollups for fast API and consumer dashboard queries
CREATE TABLE IF NOT EXISTS analytics.hourly_api_metrics (
  id                    UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  bucket_start          TIMESTAMPTZ NOT NULL,
  api_id                UUID,
  api_slug              VARCHAR(150) NOT NULL DEFAULT '',
  api_version           VARCHAR(50) NOT NULL DEFAULT '',
  total_requests        BIGINT NOT NULL DEFAULT 0,
  success_requests      BIGINT NOT NULL DEFAULT 0,
  client_error_requests BIGINT NOT NULL DEFAULT 0,
  server_error_requests BIGINT NOT NULL DEFAULT 0,
  total_duration_ms     BIGINT NOT NULL DEFAULT 0,
  min_duration_ms       INTEGER,
  max_duration_ms       INTEGER,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_hourly_api_metrics_bucket
  ON analytics.hourly_api_metrics (
    bucket_start,
    COALESCE(api_id, '00000000-0000-0000-0000-000000000000'::uuid),
    api_slug,
    api_version
  );

CREATE INDEX IF NOT EXISTS idx_hourly_api_metrics_api_bucket
  ON analytics.hourly_api_metrics (api_id, bucket_start DESC)
  WHERE api_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS analytics.hourly_consumer_metrics (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  bucket_start      TIMESTAMPTZ NOT NULL,
  consumer_id       UUID NOT NULL,
  api_id            UUID,
  api_slug          VARCHAR(150) NOT NULL DEFAULT '',
  subscription_id   UUID,
  total_requests    BIGINT NOT NULL DEFAULT 0,
  error_requests    BIGINT NOT NULL DEFAULT 0,
  total_duration_ms BIGINT NOT NULL DEFAULT 0,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_hourly_consumer_metrics_bucket
  ON analytics.hourly_consumer_metrics (
    bucket_start,
    consumer_id,
    COALESCE(api_id, '00000000-0000-0000-0000-000000000000'::uuid),
    api_slug
  );

CREATE INDEX IF NOT EXISTS idx_hourly_consumer_metrics_consumer_bucket
  ON analytics.hourly_consumer_metrics (consumer_id, bucket_start DESC);
