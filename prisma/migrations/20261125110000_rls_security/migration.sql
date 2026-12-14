BEGIN;
-- =========================================================
-- AGENTFLOW: ROW LEVEL SECURITY
-- =========================================================

-- 1. Current authenticated application user
-- The user ID is set by the trusted backend after JWT verification.

CREATE OR REPLACE FUNCTION public.current_app_user()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
    SELECT NULLIF(
        pg_catalog.current_setting('app.current_user_id', true),
        ''
    )::uuid;
$$;

REVOKE ALL ON FUNCTION public.current_app_user() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.current_app_user() FROM anon;

GRANT EXECUTE ON FUNCTION public.current_app_user() TO authenticated;


-- 2. Check whether the current user belongs to a workspace.
-- SECURITY DEFINER avoids recursive RLS checks on workspace_members.

CREATE OR REPLACE FUNCTION public.is_workspace_member(
    p_workspace_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.workspace_members AS wm
        WHERE wm.workspace_id = p_workspace_id
          AND wm.user_id = public.current_app_user()
    );
$$;


-- Allow users to view another user's basic account/profile
-- information only when they share a workspace.

CREATE OR REPLACE FUNCTION public.can_view_workspace_user(
    p_target_user_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.workspace_members AS viewer
        JOIN public.workspace_members AS target
          ON target.workspace_id = viewer.workspace_id
        WHERE viewer.user_id = public.current_app_user()
          AND target.user_id = p_target_user_id
    );
$$;

REVOKE ALL ON FUNCTION public.can_view_workspace_user(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_view_workspace_user(uuid) FROM anon;

GRANT EXECUTE ON FUNCTION public.can_view_workspace_user(uuid)
TO authenticated;


-- 3. Check whether the current user is an owner or admin.

CREATE OR REPLACE FUNCTION public.is_workspace_admin_or_owner(
    p_workspace_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.workspace_members AS wm
        WHERE wm.workspace_id = p_workspace_id
          AND wm.user_id = public.current_app_user()
          AND wm.role IN ('owner', 'admin')
    );
$$;


-- 4. Verify actual workspace ownership.
-- This checks workspaces.owner_id, not just the membership role.

CREATE OR REPLACE FUNCTION public.is_workspace_owner(
    p_workspace_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.workspaces AS w
        WHERE w.id = p_workspace_id
          AND w.owner_id = public.current_app_user()
    );
$$;


-- 5. Restrict helper function execution.

REVOKE ALL ON FUNCTION public.is_workspace_member(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_workspace_member(uuid) FROM anon;

REVOKE ALL ON FUNCTION public.is_workspace_admin_or_owner(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_workspace_admin_or_owner(uuid) FROM anon;

REVOKE ALL ON FUNCTION public.is_workspace_owner(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_workspace_owner(uuid) FROM anon;

GRANT EXECUTE ON FUNCTION public.is_workspace_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_workspace_admin_or_owner(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_workspace_owner(uuid) TO authenticated;


-- =========================================================
-- 6. USERS POLICIES
-- =========================================================



-- =========================================================
-- 6. USERS POLICIES
-- =========================================================

CREATE POLICY users_select_workspace_members
ON public.users
FOR SELECT
TO authenticated
USING (
    id = public.current_app_user()
    OR public.can_view_workspace_user(id)
);


-- =========================================================
-- 7. PROFILES POLICIES
-- =========================================================

CREATE POLICY profiles_select_workspace_members
ON public.profiles
FOR SELECT
TO authenticated
USING (
    id = public.current_app_user()
    OR public.can_view_workspace_user(id)
);



-- =========================================================
-- 8. WORKSPACES POLICIES
-- =========================================================

-- A user can read their own workspaces and workspaces
-- where they are a member.

CREATE POLICY workspaces_select_access
ON public.workspaces
FOR SELECT
TO authenticated
USING (
    owner_id = public.current_app_user()
    OR public.is_workspace_member(id)
);


-- A user can create a workspace only for themselves.

CREATE POLICY workspaces_insert_owner
ON public.workspaces
FOR INSERT
TO authenticated
WITH CHECK (
    owner_id = public.current_app_user()
);


-- Owners and admins can update workspace details.

CREATE POLICY workspaces_update_owner_or_admin
ON public.workspaces
FOR UPDATE
TO authenticated
USING (
    owner_id = public.current_app_user()
    OR public.is_workspace_admin_or_owner(id)
)
WITH CHECK (
    owner_id = public.current_app_user()
    OR public.is_workspace_admin_or_owner(id)
);


-- Only the actual workspace owner can delete it.

CREATE POLICY workspaces_delete_owner
ON public.workspaces
FOR DELETE
TO authenticated
USING (
    owner_id = public.current_app_user()
);


-- =========================================================
-- 9. WORKSPACE MEMBERS POLICIES
-- =========================================================

-- Members can see all memberships in their workspace.

CREATE POLICY workspace_members_select_access
ON public.workspace_members
FOR SELECT
TO authenticated
USING (
    public.is_workspace_member(workspace_id)
);


-- During workspace creation, the authenticated user can
-- create their own owner membership.
-- This does not permit arbitrary member invitations.

CREATE POLICY workspace_members_insert_initial_owner
ON public.workspace_members
FOR INSERT
TO authenticated
WITH CHECK (
    user_id = public.current_app_user()
    AND role = 'owner'
    AND public.is_workspace_owner(workspace_id)
);


-- =========================================================
-- 10. COLUMN-LEVEL UPDATE PERMISSIONS
-- =========================================================

-- Prevent changing owner_id through ordinary authenticated queries.
-- Prisma can update workspace details and updated_at.

REVOKE UPDATE
ON TABLE public.workspaces
FROM authenticated;

GRANT UPDATE (
    name,
    description,
    updated_at
)
ON TABLE public.workspaces
TO authenticated;


-- =========================================================
--  COLUMN-LEVEL SELECT SECURITY
-- =========================================================

-- Remove existing table-level and column-level SELECT access.
REVOKE SELECT ON TABLE public.users FROM authenticated;
REVOKE SELECT (
    id,
    email,
    password_hash,
    is_verified,
    is_active,
    created_at,
    updated_at
)
ON public.users FROM authenticated;

REVOKE SELECT ON TABLE public.profiles FROM authenticated;
REVOKE SELECT (
    id,
    full_name,
    username,
    avatar_url,
    bio,
    phone,
    timezone,
    created_at,
    updated_at
)
ON public.profiles FROM authenticated;

-- Grant only the columns required by the application.
GRANT SELECT (
    id,
    email,
    is_verified,
    is_active,
    created_at
)
ON public.users TO authenticated;

GRANT SELECT (
    id,
    full_name,
    username,
    avatar_url,
    timezone
)
ON public.profiles TO authenticated;

COMMIT;