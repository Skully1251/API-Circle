-- Admin service: audit logs table for administrative and security-sensitive events

CREATE TABLE IF NOT EXISTS admin.audit_logs (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    actor_id        UUID NOT NULL,
    actor_email     VARCHAR(255),
    action          VARCHAR(100) NOT NULL,
    resource_type   VARCHAR(50) NOT NULL,
    resource_id     UUID,
    target_user_id  UUID,
    details         JSONB NOT NULL DEFAULT '{}'::jsonb,
    ip_address      VARCHAR(45),
    user_agent      TEXT,
    status          VARCHAR(20) NOT NULL DEFAULT 'success' CHECK (status IN ('success', 'failure')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_id ON admin.audit_logs (actor_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_target_user_id ON admin.audit_logs (target_user_id) WHERE target_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON admin.audit_logs (action);
CREATE INDEX IF NOT EXISTS idx_audit_logs_resource ON admin.audit_logs (resource_type, resource_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON admin.audit_logs (created_at DESC);
