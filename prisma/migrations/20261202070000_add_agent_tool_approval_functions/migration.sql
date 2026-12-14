-- =========================================================
-- AGENT TOOL APPROVAL TRANSITIONS
-- =========================================================

-- Approve a pending tool call.
-- The caller can only approve their own unexpired request.

CREATE OR REPLACE FUNCTION public.approve_agent_tool_call(
    p_approval_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
    affected_rows integer;
BEGIN
    UPDATE public.agent_tool_approvals
    SET
        status = 'approved',
        approved_at = pg_catalog.now()
    WHERE id = p_approval_id
      AND user_id = public.current_app_user()
      AND status = 'pending'
      AND expires_at > pg_catalog.now();

    GET DIAGNOSTICS affected_rows = ROW_COUNT;

    RETURN affected_rows = 1;
END;
$$;


-- Reject a pending, unexpired tool call.

CREATE OR REPLACE FUNCTION public.reject_agent_tool_call(
    p_approval_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
    affected_rows integer;
BEGIN
    UPDATE public.agent_tool_approvals
    SET status = 'rejected'
    WHERE id = p_approval_id
      AND user_id = public.current_app_user()
      AND status = 'pending'
      AND expires_at > pg_catalog.now();

    GET DIAGNOSTICS affected_rows = ROW_COUNT;

    RETURN affected_rows = 1;
END;
$$;


-- Restrict function execution.

REVOKE ALL ON FUNCTION public.approve_agent_tool_call(uuid)
FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION public.reject_agent_tool_call(uuid)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.approve_agent_tool_call(uuid)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.reject_agent_tool_call(uuid)
TO authenticated;