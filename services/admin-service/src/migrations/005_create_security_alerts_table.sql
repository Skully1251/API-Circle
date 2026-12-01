-- Admin service: security alerts for anomaly detection, lockouts, and privilege events

CREATE TABLE IF NOT EXISTS admin.security_alerts (
    id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    alert_type        VARCHAR(100) NOT NULL,
    severity          VARCHAR(20) NOT NULL DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high', 'critical')),
    status            VARCHAR(20) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'acknowledged', 'resolved')),
    title             VARCHAR(255) NOT NULL,
    description       TEXT,
    target_user_id    UUID,
    source_service    VARCHAR(100),
    details           JSONB NOT NULL DEFAULT '{}'::jsonb,
    acknowledged_by   UUID,
    acknowledged_at   TIMESTAMPTZ,
    resolved_by       UUID,
    resolved_at       TIMESTAMPTZ,
    resolution_notes  TEXT,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_security_alerts_open ON admin.security_alerts (severity, created_at DESC) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS idx_security_alerts_target_user ON admin.security_alerts (target_user_id) WHERE target_user_id IS NOT NULL;
