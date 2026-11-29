-- Raw telemetry events ingested from Kafka topic api.usage.events
CREATE TABLE IF NOT EXISTS analytics.usage_events (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  correlation_id  VARCHAR(128),
  api_id          UUID,
  api_slug        VARCHAR(150) NOT NULL DEFAULT '',
  api_version     VARCHAR(50) NOT NULL DEFAULT '',
  consumer_id     UUID NOT NULL,
  subscription_id UUID,
  api_key_id      UUID,
  endpoint_path   VARCHAR(500) NOT NULL DEFAULT '/',
  http_method     VARCHAR(16) NOT NULL DEFAULT 'GET',
  status_code     INTEGER NOT NULL,
  duration_ms     INTEGER NOT NULL CHECK (duration_ms >= 0),
  request_bytes   INTEGER NOT NULL DEFAULT 0 CHECK (request_bytes >= 0),
  response_bytes  INTEGER NOT NULL DEFAULT 0 CHECK (response_bytes >= 0),
  ip_address      VARCHAR(64),
  user_agent      TEXT,
  is_error        BOOLEAN NOT NULL DEFAULT FALSE,
  occurred_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_usage_events_api_occurred
  ON analytics.usage_events (api_id, occurred_at DESC)
  WHERE api_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_usage_events_slug_occurred
  ON analytics.usage_events (api_slug, api_version, occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_usage_events_consumer_occurred
  ON analytics.usage_events (consumer_id, occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_usage_events_sub_occurred
  ON analytics.usage_events (subscription_id, occurred_at DESC)
  WHERE subscription_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_usage_events_occurred
  ON analytics.usage_events (occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_usage_events_correlation
  ON analytics.usage_events (correlation_id)
  WHERE correlation_id IS NOT NULL;
