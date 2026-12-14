import "server-only";
import { z } from "zod";
import { createHash } from "node:crypto";
import { Prisma } from "@/lib/generated/prisma/client";

import { withUser } from "@/lib/security/with-user";
import type {
  AgentToolMetadata,
  ToolExecutionContext,
} from "@/modules/agents/registry/tool.types";
import type { AgentToolCall } from "@/modules/agents/types/agent.types";

const APPROVAL_EXPIRY_MINUTES = 15;

export interface VerifyToolApprovalInput {
  approvalId: string;
  toolCall: AgentToolCall;
  metadata: AgentToolMetadata;
}

/**
 * Sort object keys recursively so equivalent JSON arguments
 * always produce the same SHA-256 hash.
 */
function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }

  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, nestedValue]) => [key, canonicalize(nestedValue)])
    );
  }

  return value;
}

const SENSITIVE_ARG_KEYS = new Set([
  "apikey",
  "api_key",
  "token",
  "accesstoken",
  "access_token",
  "refreshtoken",
  "refresh_token",
  "password",
  "secret",
  "authorization",
]);

function sanitizePreviewValue(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || value === undefined) {
    return value;
  }
  if (typeof value === "string") {
    return value.length > 500 ? `${value.slice(0, 500)}…` : value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizePreviewValue(item, depth + 1));
  }
  if (typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [
        k,
        SENSITIVE_ARG_KEYS.has(k.toLowerCase())
          ? "[REDACTED]"
          : sanitizePreviewValue(v, depth + 1),
      ]),
    );
  }
  return value;
}

function buildApprovalPreview(
  toolCall: AgentToolCall,
  metadata: AgentToolMetadata,
): Prisma.InputJsonValue {
  return JSON.parse(
    JSON.stringify({
      toolName: metadata.name,
      description: metadata.description,
      riskLevel: metadata.riskLevel,
      category: metadata.category,
      arguments: sanitizePreviewValue(toolCall.arguments),
    }),
  ) as Prisma.InputJsonValue;
}

export function hashToolArguments(
  arguments_: Record<string, unknown>
): string {
  const canonicalJson = JSON.stringify(canonicalize(arguments_));

  return createHash("sha256")
    .update(canonicalJson)
    .digest("hex");
}

/**
 * Creates an approval request for a validated tool call.
 *
 * This function only records the approval request.
 * It never executes the underlying tool.
 */
export async function createToolApproval(
  toolCall: AgentToolCall,
  metadata: AgentToolMetadata,
  context: ToolExecutionContext
) {
  if (!metadata.requiresApproval) {
    throw new Error(
      `Tool "${metadata.name}" does not require approval.`
    );
  }

  if (toolCall.name !== metadata.name) {
    throw new Error("Tool call metadata does not match the registered tool.");
  }

  if (!toolCall.id.trim()) {
    throw new Error("A valid tool call ID is required.");
  }

  const argumentsHash = hashToolArguments(toolCall.arguments);
  const preview = buildApprovalPreview(toolCall, metadata);

  const workspaceId =
    typeof toolCall.arguments.workspaceId === "string"
      ? toolCall.arguments.workspaceId
      : null;

  const expiresAt = new Date(
    Date.now() + APPROVAL_EXPIRY_MINUTES * 60 * 1000
  );

  return withUser(context.userId, async (tx) => {
    return tx.agent_tool_approvals.create({
      data: {
        tool_call_id: toolCall.id,
        user_id: context.userId,
        conversation_id: context.conversationId,
        thread_id: context.threadId ?? null,
        workspace_id: workspaceId,
        tool_name: metadata.name,
        arguments_hash: argumentsHash,
        preview,
        status: "pending",
        expires_at: expiresAt,
      },
      select: {
        id: true,
        tool_call_id: true,
        tool_name: true,
        status: true,
        expires_at: true,
        created_at: true,
      },
    });
  });
}

export async function getToolApproval(
  approvalId: string,
  userId: string,
) {
  return withUser(userId, async (tx) => {
    return tx.agent_tool_approvals.findFirst({
      where: {
        id: approvalId,
        user_id: userId,
      },
      select: {
        id: true,
        tool_call_id: true,
        conversation_id: true,
        thread_id: true,
        status: true,
        expires_at: true,
      },
    });
  });
}

/**
 * Approves a pending request through the restricted database function.
 */
export async function approveToolCall(
  approvalId: string,
  context: ToolExecutionContext
): Promise<boolean> {
  return withUser(context.userId, async (tx) => {
    const rows = await tx.$queryRaw<Array<{ approved: boolean }>>`
      SELECT public.approve_agent_tool_call(${approvalId}::uuid) AS approved
    `;

    return rows[0]?.approved === true;
  });
}

/**
 * Rejects a pending request through the restricted database function.
 */
export async function rejectToolCall(
  approvalId: string,
  context: ToolExecutionContext
): Promise<boolean> {
  return withUser(context.userId, async (tx) => {
    const rows = await tx.$queryRaw<Array<{ rejected: boolean }>>`
      SELECT public.reject_agent_tool_call(${approvalId}::uuid) AS rejected
    `;

    return rows[0]?.rejected === true;
  });
}

/**
 * Verifies that an approved request matches the exact tool operation.
 *
 * Approval is valid only for the authenticated user, conversation,
 * tool call, registered tool, and original arguments.
 */
export async function verifyToolApproval(
  input: VerifyToolApprovalInput,
  context: ToolExecutionContext
): Promise<boolean> {
  const approvalIdResult = z.string().uuid().safeParse(input.approvalId);

  if (!approvalIdResult.success) {
    return false;
  }

  if (
    !input.metadata.requiresApproval ||
    input.toolCall.name !== input.metadata.name ||
    !input.toolCall.id.trim()
  ) {
    return false;
  }

  const argumentsHash = hashToolArguments(input.toolCall.arguments);

  return withUser(context.userId, async (tx) => {
    const approval = await tx.agent_tool_approvals.findFirst({
      where: {
        id: approvalIdResult.data,
        user_id: context.userId,
        conversation_id: context.conversationId,
        tool_call_id: input.toolCall.id,
        tool_name: input.metadata.name,
        arguments_hash: argumentsHash,
        status: "approved",
        approved_at: { not: null },
        consumed_at: null,
        expires_at: { gt: new Date() },
      },
      select: {
        id: true,
      },
    });

    return approval !== null;
  });
}

export interface PendingApprovalItem {
  id: string;
  toolCallId: string;
  toolName: string;
  status: string;
  conversationId: string;
  threadId: string | null;
  preview: Record<string, unknown> | null;
  expiresAt: string;
  createdAt: string;
  source: "workflow" | "agent_chat";
  executionId: string | null;
  workflowId: string | null;
  workflowName: string | null;
  nodeId: string | null;
}

/**
 * Lists all pending (non-expired) human approval requests for a user,
 * enriched with paused workflow execution context when applicable.
 */
export async function listPendingApprovals(
  userId: string,
): Promise<PendingApprovalItem[]> {
  return withUser(userId, async (tx) => {
    const now = new Date();
    const [approvals, pausedExecutions] = await Promise.all([
      tx.agent_tool_approvals.findMany({
        where: {
          user_id: userId,
          status: "pending",
          expires_at: { gt: now },
        },
        orderBy: { created_at: "desc" },
        select: {
          id: true,
          tool_call_id: true,
          tool_name: true,
          status: true,
          conversation_id: true,
          thread_id: true,
          preview: true,
          expires_at: true,
          created_at: true,
        },
      }),
      tx.workflow_executions.findMany({
        where: {
          user_id: userId,
          status: "awaiting_approval",
        },
        select: {
          id: true,
          workflow_id: true,
          state: true,
          workflows: { select: { name: true } },
        },
      }),
    ]);

    const executionByApprovalId = new Map<
      string,
      { executionId: string; workflowId: string; workflowName: string; nodeId: string | null }
    >();

    for (const exec of pausedExecutions) {
      const state = exec.state as {
        pendingApproval?: { approvalId?: string; nodeId?: string };
      } | null;
      const approvalId = state?.pendingApproval?.approvalId;
      if (approvalId) {
        executionByApprovalId.set(approvalId, {
          executionId: exec.id,
          workflowId: exec.workflow_id,
          workflowName: exec.workflows.name,
          nodeId: state?.pendingApproval?.nodeId ?? null,
        });
      }
    }

    return approvals.map((row) => {
      const wf = executionByApprovalId.get(row.id);
      return {
        id: row.id,
        toolCallId: row.tool_call_id,
        toolName: row.tool_name,
        status: row.status,
        conversationId: row.conversation_id,
        threadId: row.thread_id,
        preview: (row.preview as Record<string, unknown> | null) ?? null,
        expiresAt: row.expires_at.toISOString(),
        createdAt: row.created_at.toISOString(),
        source: wf ? "workflow" : "agent_chat",
        executionId: wf?.executionId ?? null,
        workflowId: wf?.workflowId ?? null,
        workflowName: wf?.workflowName ?? null,
        nodeId: wf?.nodeId ?? null,
      };
    });
  });
}