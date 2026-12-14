
-- Atomically consume an approved tool request.
-- The approval can only be consumed once by its owner,
-- for the exact tool call and argument hash.

CREATE OR REPLACE FUNCTION public.consume_agent_tool_approval(
    p_approval_id uuid,
    p_tool_call_id varchar,
    p_conversation_id uuid,
    p_tool_name varchar,
    p_arguments_hash char(64)
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
    affected_rows integer;
BEGIN
    IF public.current_app_user() IS NULL THEN
        RETURN false;
    END IF;
    UPDATE public.agent_tool_approvals
    SET consumed_at = pg_catalog.now()
    WHERE id = p_approval_id
      AND user_id = public.current_app_user()
      AND conversation_id = p_conversation_id
      AND tool_call_id = p_tool_call_id
      AND tool_name = p_tool_name
      AND arguments_hash = p_arguments_hash
      AND status = 'approved'
      AND approved_at IS NOT NULL
      AND consumed_at IS NULL
      AND expires_at > pg_catalog.now();

    GET DIAGNOSTICS affected_rows = ROW_COUNT;

    RETURN affected_rows = 1;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_agent_tool_approval(
    uuid, varchar, uuid, varchar, char
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.consume_agent_tool_approval(
    uuid, varchar, uuid, varchar, char
) TO authenticated;
