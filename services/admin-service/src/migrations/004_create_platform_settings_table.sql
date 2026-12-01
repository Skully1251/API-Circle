-- Admin service: platform-wide configuration settings

CREATE TABLE IF NOT EXISTS admin.platform_settings (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    key             VARCHAR(100) UNIQUE NOT NULL,
    value           JSONB NOT NULL DEFAULT '{}'::jsonb,
    description     TEXT,
    updated_by      UUID,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_platform_settings_key ON admin.platform_settings (key);
