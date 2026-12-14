-- CreateTable
CREATE TABLE "agent_tool_approvals" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tool_call_id" VARCHAR(255) NOT NULL,
    "user_id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "workspace_id" UUID,
    "tool_name" VARCHAR(100) NOT NULL,
    "arguments_hash" CHAR(64) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
    "approved_at" TIMESTAMPTZ(6),
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_tool_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_tool_executions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tool_call_id" VARCHAR(255) NOT NULL,
    "user_id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "workspace_id" UUID,
    "tool_name" VARCHAR(100) NOT NULL,
    "arguments_hash" CHAR(64) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
    "result" JSONB,
    "error" TEXT,
    "started_at" TIMESTAMPTZ(6),
    "completed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_tool_executions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_agent_tool_approvals_user_status" ON "agent_tool_approvals"("user_id", "status");

-- CreateIndex
CREATE INDEX "idx_agent_tool_approvals_conversation" ON "agent_tool_approvals"("conversation_id");

-- CreateIndex
CREATE INDEX "idx_agent_tool_approvals_expiry" ON "agent_tool_approvals"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "unique_agent_tool_approval_call" ON "agent_tool_approvals"("user_id", "tool_call_id");

-- CreateIndex
CREATE INDEX "idx_agent_tool_executions_user_status" ON "agent_tool_executions"("user_id", "status");

-- CreateIndex
CREATE INDEX "idx_agent_tool_executions_conversation" ON "agent_tool_executions"("conversation_id");

-- CreateIndex
CREATE INDEX "idx_agent_tool_executions_created" ON "agent_tool_executions"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "unique_agent_tool_execution_call" ON "agent_tool_executions"("user_id", "tool_call_id");

-- AddForeignKey
ALTER TABLE "agent_tool_approvals" ADD CONSTRAINT "agent_tool_approvals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "agent_tool_approvals" ADD CONSTRAINT "agent_tool_approvals_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "agent_tool_approvals" ADD CONSTRAINT "agent_tool_approvals_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "agent_tool_executions" ADD CONSTRAINT "agent_tool_executions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "agent_tool_executions" ADD CONSTRAINT "agent_tool_executions_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "agent_tool_executions" ADD CONSTRAINT "agent_tool_executions_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- =========================================================
-- AGENT TOOL APPROVALS AND EXECUTIONS: SECURITY
-- =========================================================

-- 1. Validate supported statuses.

ALTER TABLE public.agent_tool_approvals
ADD CONSTRAINT agent_tool_approvals_status_check
CHECK (
    status IN ('pending', 'approved', 'rejected', 'expired')
);

ALTER TABLE public.agent_tool_executions
ADD CONSTRAINT agent_tool_executions_status_check
CHECK (
    status IN (
        'pending',
        'running',
        'succeeded',
        'failed',
        'timed_out'
    )
);


-- 2. Enable Row Level Security.

ALTER TABLE public.agent_tool_approvals
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.agent_tool_executions
ENABLE ROW LEVEL SECURITY;


-- =========================================================
-- 3. APPROVAL POLICIES
-- =========================================================

-- Users can view only their own approval records.

CREATE POLICY agent_tool_approvals_select_own
ON public.agent_tool_approvals
FOR SELECT
TO authenticated
USING (
    user_id = public.current_app_user()
);


-- Users can create approvals only for their own conversations
-- and workspaces they belong to.

CREATE POLICY agent_tool_approvals_insert_own
ON public.agent_tool_approvals
FOR INSERT
TO authenticated
WITH CHECK (
    user_id = public.current_app_user()
    AND status = 'pending'
    AND approved_at IS NULL
    AND EXISTS (
        SELECT 1
        FROM public.conversations AS c
        WHERE c.id = conversation_id
          AND c.user_id = public.current_app_user()
    )
    AND (
        workspace_id IS NULL
        OR public.is_workspace_member(workspace_id)
    )
);


-- =========================================================
-- 4. EXECUTION POLICIES
-- =========================================================

-- Users can view only their own execution records.

CREATE POLICY agent_tool_executions_select_own
ON public.agent_tool_executions
FOR SELECT
TO authenticated
USING (
    user_id = public.current_app_user()
);


-- Execution records must belong to the authenticated user
-- and reference that user's conversation.

CREATE POLICY agent_tool_executions_insert_own
ON public.agent_tool_executions
FOR INSERT
TO authenticated
WITH CHECK (
    user_id = public.current_app_user()
    AND status = 'pending'
    AND result IS NULL
    AND started_at IS NULL
    AND completed_at IS NULL
    AND EXISTS (
        SELECT 1
        FROM public.conversations AS c
        WHERE c.id = conversation_id
          AND c.user_id = public.current_app_user()
    )
    AND (
        workspace_id IS NULL
        OR public.is_workspace_member(workspace_id)
    )
);


-- Only the owning user can update execution records.

CREATE POLICY agent_tool_executions_update_own
ON public.agent_tool_executions
FOR UPDATE
TO authenticated
USING (
    user_id = public.current_app_user()
)
WITH CHECK (
    user_id = public.current_app_user()
);


-- =========================================================
-- 5. TABLE PERMISSIONS
-- =========================================================

REVOKE ALL ON TABLE public.agent_tool_approvals
FROM PUBLIC, anon;

REVOKE ALL ON TABLE public.agent_tool_executions
FROM PUBLIC, anon;

-- No direct deletion permissions.
-- Approval and execution lifecycle is managed by server code.

GRANT SELECT, INSERT
ON TABLE public.agent_tool_approvals
TO authenticated;

GRANT SELECT, INSERT
ON TABLE public.agent_tool_executions
TO authenticated;

GRANT UPDATE (
    status,
    result,
    error,
    started_at,
    completed_at
)
ON TABLE public.agent_tool_executions
TO authenticated;