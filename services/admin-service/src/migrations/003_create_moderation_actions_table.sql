-- Admin service: moderation actions table for users, providers, APIs, organizations, and API keys

CREATE TABLE IF NOT EXISTS admin.moderation_actions (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    target_type     VARCHAR(50) NOT NULL CHECK (target_type IN ('user', 'provider', 'api', 'organization', 'api_key')),
    target_id       UUID NOT NULL,
    action          VARCHAR(50) NOT NULL CHECK (action IN ('suspend', 'unsuspend', 'ban', 'unban', 'approve', 'reject', 'flag', 'verify', 'revoke')),
    reason          TEXT NOT NULL,
    notes           TEXT,
    status          VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'resolved', 'revoked')),
    moderator_id    UUID NOT NULL,
    resolved_by     UUID,
    resolved_at     TIMESTAMPTZ,
    resolution_notes TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_moderation_target ON admin.moderation_actions (target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_moderation_active ON admin.moderation_actions (status, created_at DESC) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_moderation_moderator ON admin.moderation_actions (moderator_id);
