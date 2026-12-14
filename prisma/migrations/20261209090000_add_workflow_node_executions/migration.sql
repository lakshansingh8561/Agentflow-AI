BEGIN;

-- =========================================================
-- 1. WORKFLOW NODE EXECUTIONS
-- =========================================================

CREATE TABLE public.workflow_node_executions (
    id UUID NOT NULL DEFAULT gen_random_uuid(),
    execution_id UUID NOT NULL,
    user_id UUID NOT NULL,
    node_id VARCHAR(128) NOT NULL,
    node_type VARCHAR(40) NOT NULL,
    status VARCHAR(40) NOT NULL DEFAULT 'pending',
    input JSONB,
    output JSONB,
    error JSONB,
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 1,
    idempotency_key VARCHAR(255),
    started_at TIMESTAMPTZ(6),
    completed_at TIMESTAMPTZ(6),
    next_retry_at TIMESTAMPTZ(6),
    created_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT workflow_node_executions_pkey PRIMARY KEY (id),
    CONSTRAINT workflow_node_executions_unique_node
        UNIQUE (execution_id, node_id),
    CONSTRAINT workflow_node_executions_attempts_check
        CHECK (attempts >= 0 AND max_attempts >= 1),
    CONSTRAINT workflow_node_executions_status_check
        CHECK (
            status IN (
                'pending',
                'running',
                'awaiting_approval',
                'waiting_for_clarification',
                'retrying',
                'completed',
                'failed',
                'skipped'
            )
        ),
    CONSTRAINT workflow_node_executions_type_check
        CHECK (
            node_type IN (
                'trigger',
                'ai_agent',
                'condition',
                'action',
                'approval'
            )
        )
);

-- =========================================================
-- 2. INDEXES
-- =========================================================

CREATE INDEX idx_workflow_node_executions_execution_created
ON public.workflow_node_executions(execution_id, created_at);

CREATE INDEX idx_workflow_node_executions_user_status
ON public.workflow_node_executions(user_id, status);

-- =========================================================
-- 3. FOREIGN KEYS
-- =========================================================

ALTER TABLE public.workflow_node_executions
ADD CONSTRAINT workflow_node_executions_execution_id_fkey
FOREIGN KEY (execution_id)
REFERENCES public.workflow_executions(id)
ON DELETE CASCADE
ON UPDATE NO ACTION;

ALTER TABLE public.workflow_node_executions
ADD CONSTRAINT workflow_node_executions_user_id_fkey
FOREIGN KEY (user_id)
REFERENCES public.users(id)
ON DELETE CASCADE
ON UPDATE NO ACTION;

-- =========================================================
-- 4. ROW LEVEL SECURITY
-- =========================================================

ALTER TABLE public.workflow_node_executions ENABLE ROW LEVEL SECURITY;

CREATE POLICY workflow_node_executions_select_own
ON public.workflow_node_executions
FOR SELECT
TO authenticated
USING (
    user_id = public.current_app_user()
);

CREATE POLICY workflow_node_executions_insert_own
ON public.workflow_node_executions
FOR INSERT
TO authenticated
WITH CHECK (
    user_id = public.current_app_user()
    AND EXISTS (
        SELECT 1
        FROM public.workflow_executions AS we
        WHERE we.id = execution_id
          AND we.user_id = public.current_app_user()
    )
);

CREATE POLICY workflow_node_executions_update_own
ON public.workflow_node_executions
FOR UPDATE
TO authenticated
USING (
    user_id = public.current_app_user()
)
WITH CHECK (
    user_id = public.current_app_user()
    AND EXISTS (
        SELECT 1
        FROM public.workflow_executions AS we
        WHERE we.id = execution_id
          AND we.user_id = public.current_app_user()
    )
);

-- =========================================================
-- 5. TABLE PERMISSIONS
-- =========================================================

REVOKE ALL ON TABLE public.workflow_node_executions
FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE
ON TABLE public.workflow_node_executions
TO authenticated;

COMMIT;
