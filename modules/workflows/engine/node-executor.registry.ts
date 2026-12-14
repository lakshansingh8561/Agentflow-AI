import type { WorkflowNodeType } from "@/modules/workflows/definitions/workflow.types";
import type { WorkflowNodeExecutor } from "@/modules/workflows/execution/node-executor.types";

export class NodeExecutorRegistry {
  private readonly executors = new Map<
    WorkflowNodeType,
    WorkflowNodeExecutor
  >();

  register(executor: WorkflowNodeExecutor): void {
    if (this.executors.has(executor.nodeType)) {
      throw new Error(
        `An executor for node type "${executor.nodeType}" is already registered.`,
      );
    }

    this.executors.set(executor.nodeType, executor);
  }

  get(nodeType: WorkflowNodeType): WorkflowNodeExecutor {
    const executor = this.executors.get(nodeType);

    if (!executor) {
      throw new Error(
        `No executor registered for node type "${nodeType}".`,
      );
    }

    return executor;
  }

  has(nodeType: WorkflowNodeType): boolean {
    return this.executors.has(nodeType);
  }
}