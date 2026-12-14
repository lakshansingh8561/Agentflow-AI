import type { WorkflowNode } from "@/modules/workflows/definitions/workflow.types";
import type { WorkflowExecutionContext } from "@/modules/workflows/execution/execution.context";
import type { WorkflowNodeExecutor } from "@/modules/workflows/execution/node-executor.types";
import type { NodeResult } from "@/modules/workflows/nodes/node.types";

import {
  TriggerNodeInputSchema,
  TriggerNodeOutputSchema,
} from "./trigger.schema";
import type {
  TriggerNodeInput,
  TriggerNodeOutput,
} from "./trigger.types";

type TriggerWorkflowNode = Extract<
  WorkflowNode,
  { type: "trigger" }
>;

export class TriggerNodeExecutor
  implements
    WorkflowNodeExecutor<
      TriggerWorkflowNode,
      TriggerNodeInput,
      TriggerNodeOutput
    >
{
  readonly nodeType = "trigger" as const;

  async execute(
    node: TriggerWorkflowNode,
    input: TriggerNodeInput,
    _context: WorkflowExecutionContext,
  ): Promise<NodeResult<TriggerNodeOutput>> {
    try {
      const parsedInput = TriggerNodeInputSchema.safeParse(input);

      if (!parsedInput.success) {
        return {
          status: "failed",
          error: {
            code: "INVALID_TRIGGER_INPUT",
            message: parsedInput.error.message,
            recoverable: false,
          },
        };
      }

      const output = TriggerNodeOutputSchema.parse({
        eventName:
          node.config.eventName ?? node.name,
        payload: parsedInput.data.payload,
        triggeredAt: parsedInput.data.triggeredAt,
      });

      return {
        status: "completed",
        output,
      };
    } catch (error) {
      return {
        status: "failed",
        error: {
          code: "TRIGGER_EXECUTION_FAILED",
          message:
            error instanceof Error
              ? error.message
              : "Trigger execution failed.",
          recoverable: false,
        },
      };
    }
  }
}