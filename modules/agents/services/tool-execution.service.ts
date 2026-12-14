
import "server-only";
import { z } from "zod";
import { Prisma } from "@/lib/generated/prisma/client";
import { withUser } from "@/lib/security/with-user";
import { toolRegistry } from "@/modules/agents/registry/tool-registry";
import type { ToolExecutionContext } from "@/modules/agents/registry/tool.types";
import type {
  AgentToolCall,
  AgentToolResult,
} from "@/modules/agents/types/agent.types";
import { assertToolPermissions } from "@/modules/agents/services/tool-permission.service";
import { hashToolArguments } from "@/modules/agents/services/tool-approval.service";

const DEFAULT_TOOL_TIMEOUT_MS = 30_000;

export interface ExecuteToolOptions {
  approvalId?: string;
  timeoutMs?: number;
}

/**
 * Converts tool output into JSON-safe data for database persistence.
 * Dates and other JSON-compatible values are serialized consistently.
 */
function toJsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

/**
 * Claims a tool call atomically.
 *
 * Approval verification and execution-record creation happen in
 * the same transaction to prevent approval-check race conditions.
 */
async function claimToolExecution(
  toolCall: AgentToolCall,
  toolName: string,
  argumentsHash: string,
  workspaceId: string | null,
  context: ToolExecutionContext,
  approvalId?: string,
): Promise<string> {
  return withUser(context.userId, async (tx) => {
    // Approval must match this exact user, conversation, tool call,
    // registered tool, and original arguments.
    if (approvalId) {
      const approvalIdResult = z.string().uuid().safeParse(approvalId);

      if (!approvalIdResult.success) {
        throw new Error("A valid approval ID is required.");
      }

      const rows = await tx.$queryRaw<Array<{ consumed: boolean }>>`
        SELECT public.consume_agent_tool_approval(
          ${approvalIdResult.data}::uuid,
          ${toolCall.id}::varchar,
          ${context.conversationId}::uuid,
          ${toolName}::varchar,
          ${argumentsHash}::char(64)
        ) AS consumed
      `;

      if (rows[0]?.consumed !== true) {
        throw new Error(
          "Approval is invalid, expired, already consumed, or does not match this tool call."
        );
      }
    }

    // The database insert policy requires a pending execution.
    const execution = await tx.agent_tool_executions.create({
      data: {
        tool_call_id: toolCall.id,
        user_id: context.userId,
        conversation_id: context.conversationId,
        workspace_id: workspaceId,
        tool_name: toolName,
        arguments_hash: argumentsHash,
        status: "pending",
      },
      select: { id: true },
    });

    // Transition to running inside the same transaction.
    await tx.agent_tool_executions.update({
      where: { id: execution.id },
      data: {
        status: "running",
        started_at: new Date(),
      },
    });

    return execution.id;
  });
}

/**
 * Persists the final execution status and result.
 */
async function updateExecution(
  executionId: string,
  context: ToolExecutionContext,
  data: {
    status: "succeeded" | "failed" | "timed_out";
    result?: Prisma.InputJsonValue;
    error?: string;
  },
): Promise<void> {
  await withUser(context.userId, async (tx) => {
    await tx.agent_tool_executions.update({
      where: {
        id: executionId,
        user_id: context.userId,
        status: "running",
      },
      data: {
        status: data.status,
        result: data.result,
        error: data.error,
        completed_at: new Date(),
      },
    });
  });
}

/**
 * Executes a registered tool only after validation, authorization,
 * approval verification, and an atomic duplicate-execution claim.
 */
export async function executeAgentTool(
  toolCall: AgentToolCall,
  context: ToolExecutionContext,
  options: ExecuteToolOptions = {},
): Promise<AgentToolResult> {
  let executionId: string | undefined;

  try {
    if (!context.userId || !context.conversationId) {
      throw new Error("A verified user and conversation are required.");
    }

    if (!toolCall.id.trim()) {
      throw new Error("A valid tool call ID is required.");
    }

    // Only registered tools can be executed.
    const tool = toolRegistry.get(toolCall.name);
    const metadata = tool.metadata;

    // Validate arguments before any authorization or database changes.
    const validatedInput = tool.inputSchema.parse(toolCall.arguments) as Record<
      string,
      unknown
    >;

    if (metadata.requiresApproval && !options.approvalId) {
      throw new Error(`Tool "${metadata.name}" requires human approval.`);
    }

    if (!metadata.requiresApproval && options.approvalId) {
      throw new Error(`Tool "${metadata.name}" does not require approval.`);
    }

    // Check application-level workspace permissions.
    await assertToolPermissions(metadata, validatedInput, context);

    // Bind approval and duplicate protection to the exact original tool arguments.
    const argumentsHash = hashToolArguments(toolCall.arguments);

    const workspaceId =
      typeof validatedInput.workspaceId === "string"
        ? validatedInput.workspaceId
        : null;

    const timeoutMs = options.timeoutMs ?? DEFAULT_TOOL_TIMEOUT_MS;

    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
      throw new Error("Tool timeout must be a positive number.");
    }
    // Claim execution and verify approval atomically.
    executionId = await claimToolExecution(
      toolCall,
      metadata.name,
      argumentsHash,
      workspaceId,
      context,
      options.approvalId,
    );

    const controller = new AbortController();

    const timeoutError = new Error(
      `Tool execution exceeded the ${timeoutMs}ms timeout.`,
    );

    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;

    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutHandle = setTimeout(() => {
        controller.abort(timeoutError);
        reject(timeoutError);
      }, timeoutMs);
    });

    // Normalize synchronous exceptions into promise rejections so the
    // timeout cleanup in finally always runs.
    const executionPromise = Promise.resolve().then(() =>
        tool.execute(validatedInput, {
            ...context,
            signal: controller.signal,
        }),
    );

    let output: unknown;
    let timedOut = false;

    try {
      output = await Promise.race([
        executionPromise,
        timeoutPromise,
      ]);
    } catch (error) {
      if (controller.signal.aborted) {
        timedOut = true;

        // Wait for the underlying operation to settle before
        // finalizing its execution record.
        await executionPromise.catch(() => undefined);

        throw timeoutError;
      }

      throw error;
    } finally {
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
      }
    }

    if (timedOut) {
      throw timeoutError;
    }

    // Validate tool output before returning or persisting it.
    const validatedOutput = tool.outputSchema.parse(output);

    await updateExecution(executionId, context, {
      status: "succeeded",
      result: toJsonValue(validatedOutput),
    });

    return {
      toolCallId: toolCall.id,
      toolName: metadata.name,
      success: true,
      result: validatedOutput,
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Tool execution failed.";

    if (executionId) {
      try {
        await updateExecution(executionId, context, {
          status: message.includes("timeout") ? "timed_out" : "failed",
          error: message,
        });
      } catch {
        // Preserve the original execution error if status persistence fails.
      }
    }

    return {
      toolCallId: toolCall.id,
      toolName: toolCall.name,
      success: false,
      error: message,
    };
  }
}
