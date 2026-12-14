
BEGIN;

-- =========================================================
-- 1. WORKFLOW DEFINITIONS
-- =========================================================

CREATE TABLE public.workflows (
    id VARCHAR(128) NOT NULL,
    user_id UUID NOT NULL,
    workspace_id UUID,
    name VARCHAR(200) NOT NULL,
    description TEXT,
    version INTEGER NOT NULL,
    status VARCHAR(20) NOT NULL,
    definition JSONB NOT NULL,
    created_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT workflows_pkey PRIMARY KEY (id),
    CONSTRAINT workflows_version_check CHECK (version > 0),
    CONSTRAINT workflows_status_check
        CHECK (status IN ('draft', 'published', 'archived'))
);

-- =========================================================
-- 2. WORKFLOW EXECUTIONS
-- =========================================================

CREATE TABLE public.workflow_executions (
    id UUID NOT NULL DEFAULT gen_random_uuid(),
    workflow_id VARCHAR(128) NOT NULL,
    workflow_version INTEGER NOT NULL,
    user_id UUID NOT NULL,
    conversation_id UUID NOT NULL,
    workspace_id UUID,
    status VARCHAR(40) NOT NULL DEFAULT 'pending',
    context JSONB NOT NULL,
    state JSONB NOT NULL,
    workflow_definition JSONB NOT NULL,
    trigger_input JSONB,
    started_at TIMESTAMPTZ(6),
    completed_at TIMESTAMPTZ(6),
    created_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT workflow_executions_pkey PRIMARY KEY (id),
    CONSTRAINT workflow_executions_version_check
        CHECK (workflow_version > 0),
    CONSTRAINT workflow_executions_status_check
        CHECK (
            status IN (
                'pending',
                'running',
                'awaiting_approval',
                'waiting_for_clarification',
                'retrying',
                'completed',
                'failed',
                'cancelled'
            )
        )
);

-- =========================================================
-- 3. INDEXES
-- =========================================================

CREATE INDEX idx_workflows_user_status
ON public.workflows(user_id, status);

CREATE INDEX idx_workflows_workspace
ON public.workflows(workspace_id);

CREATE INDEX idx_workflow_executions_user_status
ON public.workflow_executions(user_id, status);

CREATE INDEX idx_workflow_executions_workflow_version
ON public.workflow_executions(workflow_id, workflow_version);

CREATE INDEX idx_workflow_executions_conversation
ON public.workflow_executions(conversation_id);

CREATE INDEX idx_workflow_executions_created
ON public.workflow_executions(created_at);

-- =========================================================
-- 4. FOREIGN KEYS
-- =========================================================

ALTER TABLE public.workflows
ADD CONSTRAINT workflows_user_id_fkey
FOREIGN KEY (user_id)
REFERENCES public.users(id)
ON DELETE CASCADE
ON UPDATE NO ACTION;

ALTER TABLE public.workflows
ADD CONSTRAINT workflows_workspace_id_fkey
FOREIGN KEY (workspace_id)
REFERENCES public.workspaces(id)
ON DELETE SET NULL
ON UPDATE NO ACTION;

ALTER TABLE public.workflow_executions
ADD CONSTRAINT workflow_executions_workflow_id_fkey
FOREIGN KEY (workflow_id)
REFERENCES public.workflows(id)
ON DELETE RESTRICT
ON UPDATE NO ACTION;

ALTER TABLE public.workflow_executions
ADD CONSTRAINT workflow_executions_user_id_fkey
FOREIGN KEY (user_id)
REFERENCES public.users(id)
ON DELETE CASCADE
ON UPDATE NO ACTION;

ALTER TABLE public.workflow_executions
ADD CONSTRAINT workflow_executions_conversation_id_fkey
FOREIGN KEY (conversation_id)
REFERENCES public.conversations(id)
ON DELETE CASCADE
ON UPDATE NO ACTION;

ALTER TABLE public.workflow_executions
ADD CONSTRAINT workflow_executions_workspace_id_fkey
FOREIGN KEY (workspace_id)
REFERENCES public.workspaces(id)
ON DELETE SET NULL
ON UPDATE NO ACTION;

-- =========================================================
-- 5. ROW LEVEL SECURITY
-- =========================================================

ALTER TABLE public.workflows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workflow_executions ENABLE ROW LEVEL SECURITY;

-- Users can view their own workflows.
CREATE POLICY workflows_select_own
ON public.workflows
FOR SELECT
TO authenticated
USING (
    user_id = public.current_app_user()
);

-- Users can create workflows for themselves.
CREATE POLICY workflows_insert_own
ON public.workflows
FOR INSERT
TO authenticated
WITH CHECK (
    user_id = public.current_app_user()
    AND (
        workspace_id IS NULL
        OR public.is_workspace_member(workspace_id)
    )
);

-- Users can update their own workflows.
CREATE POLICY workflows_update_own
ON public.workflows
FOR UPDATE
TO authenticated
USING (
    user_id = public.current_app_user()
)
WITH CHECK (
    user_id = public.current_app_user()
    AND (
        workspace_id IS NULL
        OR public.is_workspace_member(workspace_id)
    )
);

-- Users can view only their own executions.
CREATE POLICY workflow_executions_select_own
ON public.workflow_executions
FOR SELECT
TO authenticated
USING (
    user_id = public.current_app_user()
);

-- Users can create executions for their own conversations.
CREATE POLICY workflow_executions_insert_own
ON public.workflow_executions
FOR INSERT
TO authenticated
WITH CHECK (
    user_id = public.current_app_user()
    AND status = 'pending'
    AND EXISTS (
        SELECT 1
        FROM public.conversations AS c
        WHERE c.id = conversation_id
          AND c.user_id = public.current_app_user()
    )
    AND EXISTS (
        SELECT 1
        FROM public.workflows AS w
        WHERE w.id = workflow_id
          AND w.user_id = public.current_app_user()
    )
    AND (
        workspace_id IS NULL
        OR public.is_workspace_member(workspace_id)
    )
);

-- Users can update their own execution records.
CREATE POLICY workflow_executions_update_own
ON public.workflow_executions
FOR UPDATE
TO authenticated
USING (
    user_id = public.current_app_user()
)
WITH CHECK (
    user_id = public.current_app_user()
);

-- =========================================================
-- 6. TABLE PERMISSIONS
-- =========================================================

REVOKE ALL ON TABLE public.workflows
FROM PUBLIC, anon;

REVOKE ALL ON TABLE public.workflow_executions
FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE
ON TABLE public.workflows
TO authenticated;

GRANT SELECT, INSERT, UPDATE
ON TABLE public.workflow_executions
TO authenticated;

COMMIT;
