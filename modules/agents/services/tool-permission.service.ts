import "server-only";

import { z } from "zod";

import { withUser } from "@/lib/security/with-user";
import type { AgentToolMetadata } from "@/modules/agents/registry/tool.types";
import type { ToolExecutionContext } from "@/modules/agents/registry/tool.types";

// These permissions currently require workspace membership.
// Unknown permissions are rejected by default.
const WORKSPACE_PERMISSIONS = new Set([
  "customers:read",
  "database:read",
  "documents:read",
  "tasks:create",
]);

const WorkspaceIdSchema = z.string().uuid();

/**
 * Verifies that the authenticated user is authorized to use a tool.
 *
 * The user identity comes from the verified server-side execution context.
 * Workspace membership is checked inside withUser so PostgreSQL evaluates
 * its security helper using the authenticated user's database context.
 */
export async function assertToolPermissions(
  metadata: AgentToolMetadata,
  input: Record<string, unknown>,
  context: ToolExecutionContext
): Promise<void> {
  const permissions = metadata.requiredPermissions;

  if (permissions.length === 0) {
    return;
  }

  // Reject permissions that have not been explicitly implemented.
  for (const permission of permissions) {
    if (!WORKSPACE_PERMISSIONS.has(permission)) {
      throw new Error(`Unsupported tool permission: ${permission}`);
    }
  }

  const workspaceIdResult = WorkspaceIdSchema.safeParse(input.workspaceId);

  if (!workspaceIdResult.success) {
    throw new Error(
      `Tool "${metadata.name}" requires a valid workspaceId.`
    );
  }

  const workspaceId = workspaceIdResult.data;

  const isMember = await withUser(context.userId, async (tx) => {
    const rows = await tx.$queryRaw<Array<{ is_member: boolean }>>`
      SELECT public.is_workspace_member(${workspaceId}::uuid) AS is_member
    `;

    return rows[0]?.is_member === true;
  });

  if (!isMember) {
    throw new Error(
      `User is not authorized to execute "${metadata.name}" in this workspace.`
    );
  }
}