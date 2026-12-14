import type { WorkflowNode } from "@/modules/workflows/definitions/workflow.types";
import type { WorkflowExecutionContext } from "./execution.context";
import type { NodeResult } from "@/modules/workflows/nodes/node.types";

/**
 * Common contract implemented by every workflow node executor.
 */
export interface WorkflowNodeExecutor<
  TNode extends WorkflowNode = WorkflowNode,
  TInput = unknown,
  TOutput = unknown,
> {
  /**
   * Node type supported by this executor.
   */
  readonly nodeType: TNode["type"];

  /**
   * Execute a workflow node using its resolved input and shared context.
   */
  execute(
    node: TNode,
    input: TInput,
    context: WorkflowExecutionContext,
  ): Promise<NodeResult<TOutput>>;
}