import type { WorkflowNodeType } from "@/modules/workflows/definitions/workflow.types";

/**
 * Shared metadata available to every workflow node.
 */
export interface BaseNodeDefinition {
  id: string;
  type: WorkflowNodeType;
  name: string;
  description?: string;
}

/**
 * Defines the common input/output contract of a node.
 */
export interface NodeDataContract<TInput = unknown, TOutput = unknown> {
  input: TInput;
  output: TOutput;
}

/**
 * Defines a workflow node with its configuration and data contract.
 */
export interface WorkflowNodeDefinition<
  TConfig = Record<string, unknown>,
  TInput = unknown,
  TOutput = unknown,
> extends BaseNodeDefinition {
  config: TConfig;
  dataContract: NodeDataContract<TInput, TOutput>;
}

/**
 * Common result returned by a node.
 *
 * Actual execution statuses and lifecycle handling
 * will be defined in Stage 4.3.
 */
/**
 * Standardized result returned by a workflow node executor.
 */
export interface NodeResult<TOutput = unknown> {
    status:
    | "completed"
    | "awaiting_approval"
    | "waiting_for_clarification"
    | "failed";

  output?: TOutput;

  // Used by condition nodes to select the next branch.
  branch?: "true" | "false";

  // Used when execution pauses for human approval.
  pendingApproval?: {
    approvalId: string;
    toolCallId: string;
    threadId?: string;
  };

  clarificationQuestion?: string;

  error?: {
    code: string;
    message: string;
    recoverable: boolean;
  };
}