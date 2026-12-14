
import type { WorkflowNode } from "@/modules/workflows/definitions/workflow.types";
import type { WorkflowExecutionContext } from "@/modules/workflows/execution/execution.context";
import type { WorkflowNodeExecutor } from "@/modules/workflows/execution/node-executor.types";
import type { NodeResult } from "@/modules/workflows/nodes/node.types";

import { toolRegistry } from "@/modules/agents/registry/tool-registry";
import { registerBusinessTools } from "@/modules/agents/registry/register-business-tools";
import { createToolApproval } from "@/modules/agents/services/tool-approval.service";

import {
  ApprovalNodeInputSchema,
  ApprovalNodeOutputSchema,
} from "./approval.schema";

type ApprovalWorkflowNode = Extract<WorkflowNode, { type: "approval" }>;

export class ApprovalNodeExecutor
  implements WorkflowNodeExecutor<ApprovalWorkflowNode>
{
  readonly nodeType = "approval" as const;

  async execute(
    node: ApprovalWorkflowNode,
    input: unknown,
    context: WorkflowExecutionContext,
  ): Promise<NodeResult> {
    const parsedInput = ApprovalNodeInputSchema.safeParse(input);

    if (!parsedInput.success) {
      return {
        status: "failed",
        error: {
          code: "INVALID_APPROVAL_INPUT",
          message: parsedInput.error.message,
          recoverable: false,
        },
      };
    }

    try {
      registerBusinessTools();

      const toolCall = parsedInput.data.toolCall;
      const tool = toolRegistry.get(toolCall.name);
      const metadata = tool.metadata;

      if (!metadata.requiresApproval) {
        return {
          status: "failed",
          error: {
            code: "TOOL_APPROVAL_NOT_REQUIRED",
            message: `Tool "${toolCall.name}" does not require approval.`,
            recoverable: false,
          },
        };
      }

      const approval = await createToolApproval(
        toolCall,
        metadata,
        {
          userId: parsedInput.data.userId,
          conversationId: parsedInput.data.conversationId,
          threadId: parsedInput.data.threadId ?? context.threadId,
        },
      );

      const output = ApprovalNodeOutputSchema.safeParse({
        approvalId: approval.id,
        toolCallId: approval.tool_call_id,
        status: approval.status,
      });

      if (!output.success) {
        return {
          status: "failed",
          error: {
            code: "INVALID_APPROVAL_OUTPUT",
            message: output.error.message,
            recoverable: false,
          },
        };
      }

      return {
        status: "awaiting_approval",
        pendingApproval: {
          approvalId: output.data.approvalId,
          toolCallId: output.data.toolCallId,
        },
        output: output.data,
      };
    } catch (error) {
      return {
        status: "failed",
        error: {
          code: "APPROVAL_NODE_EXECUTION_FAILED",
          message:
            error instanceof Error
              ? error.message
              : "Approval request creation failed.",
          recoverable: true,
        },
      };
    }
  }
}
