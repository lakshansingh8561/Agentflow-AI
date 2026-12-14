-- CreateTable
CREATE TABLE "customers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "created_by" UUID NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "email" VARCHAR(255),
    "phone" VARCHAR(20),
    "company" VARCHAR(150),
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tasks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "customer_id" UUID,
    "created_by" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "priority" VARCHAR(20) NOT NULL DEFAULT 'medium',
    "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
    "due_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tasks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_customers_workspace" ON "customers"("workspace_id");

-- CreateIndex
CREATE INDEX "idx_customers_creator" ON "customers"("created_by");

-- CreateIndex
CREATE INDEX "idx_customers_email" ON "customers"("email");

-- CreateIndex
CREATE INDEX "idx_customers_name" ON "customers"("name");

-- CreateIndex
CREATE UNIQUE INDEX "unique_customer_workspace" ON "customers"("id", "workspace_id");

-- CreateIndex
CREATE INDEX "idx_tasks_workspace" ON "tasks"("workspace_id");

-- CreateIndex
CREATE INDEX "idx_tasks_creator" ON "tasks"("created_by");

-- CreateIndex
CREATE INDEX "idx_tasks_customer_workspace" ON "tasks"("customer_id", "workspace_id");

-- CreateIndex
CREATE INDEX "idx_tasks_status" ON "tasks"("status");

-- CreateIndex
CREATE INDEX "idx_tasks_due_at" ON "tasks"("due_at");

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "fk_customer_workspace" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "fk_customer_creator" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "fk_task_workspace" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "fk_task_creator" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "fk_task_customer_workspace" FOREIGN KEY ("customer_id", "workspace_id") REFERENCES "customers"("id", "workspace_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- =========================================================
-- AGENTFLOW: BUSINESS TOOLS SECURITY
-- =========================================================

-- 1. Data validation constraints

ALTER TABLE public.tasks
ADD CONSTRAINT tasks_priority_check
CHECK (priority IN ('low', 'medium', 'high'));

ALTER TABLE public.tasks
ADD CONSTRAINT tasks_status_check
CHECK (
    status IN (
        'pending',
        'in_progress',
        'completed',
        'cancelled'
    )
);


-- =========================================================
-- 2. Enable Row Level Security
-- =========================================================

ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;


-- =========================================================
-- 3. CUSTOMER POLICIES
-- =========================================================

-- Workspace members can read customers in their workspace.

CREATE POLICY customers_select_workspace
ON public.customers
FOR SELECT
TO authenticated
USING (
    public.is_workspace_member(workspace_id)
);


-- Workspace members can create customers for their workspace.

CREATE POLICY customers_insert_workspace
ON public.customers
FOR INSERT
TO authenticated
WITH CHECK (
    public.is_workspace_member(workspace_id)
    AND created_by = public.current_app_user()
);


-- Customer creators and workspace administrators can update customers.

CREATE POLICY customers_update_workspace
ON public.customers
FOR UPDATE
TO authenticated
USING (
    public.is_workspace_member(workspace_id)
    AND (
        created_by = public.current_app_user()
        OR public.is_workspace_admin_or_owner(workspace_id)
    )
)
WITH CHECK (
    public.is_workspace_member(workspace_id)
    AND (
        created_by = public.current_app_user()
        OR public.is_workspace_admin_or_owner(workspace_id)
    )
);


-- Customer creators and workspace administrators can delete customers.

CREATE POLICY customers_delete_workspace
ON public.customers
FOR DELETE
TO authenticated
USING (
    public.is_workspace_member(workspace_id)
    AND (
        created_by = public.current_app_user()
        OR public.is_workspace_admin_or_owner(workspace_id)
    )
);


-- =========================================================
-- 4. TASK POLICIES
-- =========================================================

-- Workspace members can read tasks in their workspace.

CREATE POLICY tasks_select_workspace
ON public.tasks
FOR SELECT
TO authenticated
USING (
    public.is_workspace_member(workspace_id)
);


-- Workspace members can create tasks for their workspace.

CREATE POLICY tasks_insert_workspace
ON public.tasks
FOR INSERT
TO authenticated
WITH CHECK (
    public.is_workspace_member(workspace_id)
    AND created_by = public.current_app_user()
);


-- Task creators and workspace administrators can update tasks.

CREATE POLICY tasks_update_workspace
ON public.tasks
FOR UPDATE
TO authenticated
USING (
    public.is_workspace_member(workspace_id)
    AND (
        created_by = public.current_app_user()
        OR public.is_workspace_admin_or_owner(workspace_id)
    )
)
WITH CHECK (
    public.is_workspace_member(workspace_id)
    AND (
        created_by = public.current_app_user()
        OR public.is_workspace_admin_or_owner(workspace_id)
    )
);


-- Task creators and workspace administrators can delete tasks.
CREATE POLICY tasks_delete_workspace
ON public.tasks
FOR DELETE
TO authenticated
USING (
    public.is_workspace_member(workspace_id)
    AND (
        created_by = public.current_app_user()
        OR public.is_workspace_admin_or_owner(workspace_id)
    )
);


-- =========================================================
-- 5. TABLE PERMISSIONS
-- =========================================================

REVOKE ALL ON TABLE public.customers
FROM PUBLIC, anon;

REVOKE ALL ON TABLE public.tasks
FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE, DELETE
ON TABLE public.customers
TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
ON TABLE public.tasks
TO authenticated;
