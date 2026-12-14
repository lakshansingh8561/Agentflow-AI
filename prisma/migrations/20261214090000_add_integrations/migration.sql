BEGIN;

-- =========================================================
-- 1. ADD PREVIEW COLUMN TO AGENT_TOOL_APPROVALS
-- =========================================================

ALTER TABLE public.agent_tool_approvals
    ADD COLUMN IF NOT EXISTS preview JSONB;

-- =========================================================
-- 2. INTEGRATIONS TABLE
-- =========================================================

CREATE TABLE public.integrations (
    id UUID NOT NULL DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    workspace_id UUID,
    provider VARCHAR(40) NOT NULL,
    name VARCHAR(120) NOT NULL,
    mode VARCHAR(20) NOT NULL DEFAULT 'mock',
    status VARCHAR(20) NOT NULL DEFAULT 'connected',
    account_label VARCHAR(255),
    scopes TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    config JSONB NOT NULL DEFAULT '{}'::jsonb,
    last_synced_at TIMESTAMPTZ(6),
    last_error TEXT,
    created_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT integrations_pkey PRIMARY KEY (id),
    CONSTRAINT integrations_provider_check
        CHECK (provider IN ('gmail', 'google_sheets', 'slack', 'custom_rest')),
    CONSTRAINT integrations_mode_check
        CHECK (mode IN ('mock', 'live')),
    CONSTRAINT integrations_status_check
        CHECK (status IN ('connected', 'disconnected', 'expired', 'error')),
    CONSTRAINT fk_integration_user
        FOREIGN KEY (user_id) REFERENCES public.users(id)
        ON DELETE CASCADE ON UPDATE NO ACTION,
    CONSTRAINT fk_integration_workspace
        FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id)
        ON DELETE SET NULL ON UPDATE NO ACTION
);

CREATE INDEX idx_integrations_user_provider
    ON public.integrations (user_id, provider);
CREATE INDEX idx_integrations_workspace
    ON public.integrations (workspace_id);

-- =========================================================
-- 3. INTEGRATION CREDENTIALS TABLE
-- =========================================================

CREATE TABLE public.integration_credentials (
    id UUID NOT NULL DEFAULT gen_random_uuid(),
    integration_id UUID NOT NULL,
    user_id UUID NOT NULL,
    encrypted_payload TEXT NOT NULL,
    iv VARCHAR(64) NOT NULL,
    auth_tag VARCHAR(64) NOT NULL,
    key_version INTEGER NOT NULL DEFAULT 1,
    expires_at TIMESTAMPTZ(6),
    created_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT integration_credentials_pkey PRIMARY KEY (id),
    CONSTRAINT integration_credentials_integration_unique
        UNIQUE (integration_id),
    CONSTRAINT fk_integration_credential_integration
        FOREIGN KEY (integration_id) REFERENCES public.integrations(id)
        ON DELETE CASCADE ON UPDATE NO ACTION,
    CONSTRAINT fk_integration_credential_user
        FOREIGN KEY (user_id) REFERENCES public.users(id)
        ON DELETE CASCADE ON UPDATE NO ACTION
);

CREATE INDEX idx_integration_credentials_user
    ON public.integration_credentials (user_id);

-- =========================================================
-- 4. ROW LEVEL SECURITY
-- =========================================================

ALTER TABLE public.integrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integration_credentials ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.integrations TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.integration_credentials TO authenticated;

CREATE POLICY integrations_user_policy
    ON public.integrations
    FOR ALL
    TO authenticated
    USING (user_id = public.current_app_user())
    WITH CHECK (user_id = public.current_app_user());

CREATE POLICY integration_credentials_user_policy
    ON public.integration_credentials
    FOR ALL
    TO authenticated
    USING (user_id = public.current_app_user())
    WITH CHECK (user_id = public.current_app_user());

COMMIT;
