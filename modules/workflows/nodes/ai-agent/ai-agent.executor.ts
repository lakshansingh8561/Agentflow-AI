
import type { WorkflowNode } from "@/modules/workflows/definitions/workflow.types";
import type { WorkflowExecutionContext } from "@/modules/workflows/execution/execution.context";
import type { WorkflowNodeExecutor } from "@/modules/workflows/execution/node-executor.types";
import type { NodeResult } from "@/modules/workflows/nodes/node.types";
import type { AgentStateType } from "@/modules/agents/state/agent-state";
import {
  AIAgentNodeInputSchema,
  AIAgentNodeOutputSchema,
} from "./ai-agent.schema";

import { streamAgentExecution } from "@/modules/agents/services/agent-graph.service";

type AIAgentWorkflowNode = Extract<WorkflowNode, { type: "ai_agent" }>;


export class AIAgentNodeExecutor
  implements WorkflowNodeExecutor<AIAgentWorkflowNode>
{
    

  readonly nodeType = "ai_agent" as const;

  async execute(
    node: AIAgentWorkflowNode,
    input: unknown,
    context: WorkflowExecutionContext,
  ): Promise<NodeResult> {
    const parsedInput = AIAgentNodeInputSchema.safeParse(input);

    if (!parsedInput.success) {
      return {
        status: "failed",
        error: {
          code: "INVALID_AI_AGENT_INPUT",
          message: parsedInput.error.message,
          recoverable: false,
        },
      };
    }
    const threadId = parsedInput.data.threadId;
    const hasVariables =
      parsedInput.data.variables !== undefined &&
      Object.keys(parsedInput.data.variables).length > 0;
    const userInstruction = hasVariables
      ? `${node.config.instruction.trim()}\n\nWorkflow Input Context:\n${JSON.stringify(parsedInput.data.variables, null, 2)}`
      : node.config.instruction;

    try {
     let finalState: AgentStateType | undefined;

      for await (const event of streamAgentExecution({
        userId: parsedInput.data.userId,
        conversationId: parsedInput.data.conversationId,
        userInstruction,
        threadId,
      })) {
        if (event.type === "done") {
          finalState = event.state;
        }
      }

      if (!finalState) {
        return {
          status: "failed",
          error: {
            code: "AI_AGENT_NO_FINAL_STATE",
            message: "The AI Agent did not return a final execution state.",
            recoverable: true,
          },
        };
      }

      if (finalState.status === "awaiting_approval") {
        if (
          !finalState.pendingApprovalId ||
          !finalState.pendingToolCall
        ) {
          return {
            status: "failed",
            error: {
              code: "AI_AGENT_MISSING_APPROVAL",
              message: "The agent is awaiting approval but its approval details are missing.",
              recoverable: false,
            },
          };
        }

        return {
          status: "awaiting_approval",
          pendingApproval: {
            approvalId: finalState.pendingApprovalId,
            toolCallId: finalState.pendingToolCall.id,
            threadId,
          },
        };
      }

      if (finalState.status === "waiting_for_clarification") {
        return {
          status: "waiting_for_clarification",
          clarificationQuestion: finalState.finalResponse,
        };
      }

      const output = AIAgentNodeOutputSchema.safeParse({
        finalResponse: finalState.finalResponse,
        status: finalState.status,
        threadId,
      });

      if (!output.success) {
        return {
          status: "failed",
          error: {
            code: "INVALID_AI_AGENT_OUTPUT",
            message: output.error.message,
            recoverable: false,
          },
        };
      }

      if (finalState.status !== "completed") {
        return {
          status: "failed",
          output: output.data,
          error: {
            code: "AI_AGENT_EXECUTION_FAILED",
            message:
              finalState.finalResponse ||
              finalState.errors?.[0]?.message ||
              `The AI Agent finished with status "${finalState.status}".`,
            recoverable: false,
          },
        };
      }

      return {
        status: "completed",
        output: output.data,
      };
    } catch (error) {
      return {
        status: "failed",
        error: {
          code: "AI_AGENT_NODE_EXECUTION_FAILED",
          message:
            error instanceof Error
              ? error.message
              : "AI Agent execution failed.",
          recoverable: true,
        },
      };
    }
  }
}

