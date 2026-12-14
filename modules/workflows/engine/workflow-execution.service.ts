
import "server-only";

import { randomUUID } from "node:crypto";

import { WorkflowDefinitionSchema } from "@/modules/workflows/definitions/workflow.schema";
import type { WorkflowDefinition } from "@/modules/workflows/definitions/workflow.types";
import type { WorkflowExecutionContext } from "@/modules/workflows/execution/execution.context";
import type {
  NodeExecutionRecord,
  WorkflowExecutionError,
  WorkflowExecutionState,
  WorkflowExecutionStatus,
} from "@/modules/workflows/execution/execution.types";

export interface InitializeWorkflowExecutionInput {
  workflow: unknown;
  userId: string;
  conversationId: string;
  threadId?: string;
  variables?: Record<string, unknown>;
}

export interface InitializedWorkflowExecution {
  workflow: WorkflowDefinition;
  context: WorkflowExecutionContext;
  state: WorkflowExecutionState;
}

/**
 * Validates a workflow and initializes its runtime execution state.
 */
export function initializeWorkflowExecution(
  input: InitializeWorkflowExecutionInput,
): InitializedWorkflowExecution {
  const parsedWorkflow = WorkflowDefinitionSchema.safeParse(input.workflow);

  if (!parsedWorkflow.success) {
    throw new Error(
      `Invalid workflow definition: ${parsedWorkflow.error.message}`,
    );
  }

  const workflow = parsedWorkflow.data;

  if (workflow.status !== "published") {
    throw new Error(
      "Only published workflows can be executed.",
    );
  }

  const now = new Date().toISOString();
  const executionId = randomUUID();

  const context: WorkflowExecutionContext = {
    executionId,
    workflowId: workflow.id,
    workflowVersion: workflow.version,
    userId: input.userId,
    conversationId: input.conversationId,
    ...(input.threadId ? { threadId: input.threadId } : {}),
    variables: input.variables ?? {},
  };

  const state: WorkflowExecutionState = {
    executionId,
    workflowId: workflow.id,
    workflowVersion: workflow.version,
    userId: input.userId,
    status: "pending",
    currentNodeId: null,
    completedNodeIds: [],
    nodeOutputs: {},
    nodeExecutions: [],
    pendingApproval: null,
    errors: [],
    startedAt: null,
    updatedAt: now,
    completedAt: null,
  };

  return {
    workflow,
    context,
    state,
  };
}


const ALLOWED_WORKFLOW_TRANSITIONS: Record<
  WorkflowExecutionStatus,
  readonly WorkflowExecutionStatus[]
> = {
  pending: ["running", "failed", "cancelled"],
  running: [
    "awaiting_approval",
    "waiting_for_clarification",
    "retrying",
    "completed",
    "failed",
    "cancelled",
  ],
  awaiting_approval: ["running", "failed", "cancelled"],
  waiting_for_clarification: [
    "running",
    "failed",
    "cancelled",
  ],
  retrying: ["running", "failed", "cancelled"],
  completed: [],
  failed: [],
  cancelled: [],
};

/**
 * Transitions a workflow execution to its next valid status.
 */
export function transitionWorkflowExecution(
  state: WorkflowExecutionState,
  nextStatus: WorkflowExecutionStatus,
): WorkflowExecutionState {
  if (!ALLOWED_WORKFLOW_TRANSITIONS[state.status].includes(nextStatus)) {
    throw new Error(
      `Invalid workflow execution transition: ${state.status} -> ${nextStatus}.`,
    );
  }

  const now = new Date().toISOString();

  return {
    ...state,
    status: nextStatus,
    startedAt:
      nextStatus === "running" && state.startedAt === null
        ? now
        : state.startedAt,
    completedAt:
      ["completed", "failed", "cancelled"].includes(nextStatus)
        ? now
        : state.completedAt,
    updatedAt: now,
  };
}

/**
 * Starts a pending workflow execution.
 */
export function startWorkflowExecution(
  state: WorkflowExecutionState,
): WorkflowExecutionState {
  return transitionWorkflowExecution(state, "running");
}


/**
 * Records the progress and result of an individual workflow node.
 */
export function updateWorkflowExecutionProgress(
  state: WorkflowExecutionState,
  nodeExecution: NodeExecutionRecord,
): WorkflowExecutionState {
  if (state.status !== "running") {
    throw new Error(
      `Cannot update workflow progress while execution is ${state.status}.`,
    );
  }

  const existingIndex = state.nodeExecutions.findIndex(
    (record) => record.nodeId === nodeExecution.nodeId,
  );

  
  const nodeExecutions = [...state.nodeExecutions];

  if (
    existingIndex >= 0 &&
    nodeExecutions[existingIndex].status === "completed"
  ) {
    throw new Error(
      "Cannot overwrite a completed node execution.",
    );
  }

  if (existingIndex >= 0) {
    nodeExecutions[existingIndex] = nodeExecution;
  } else {
    nodeExecutions.push(nodeExecution);
  }

  const completedNodeIds =
    nodeExecution.status === "completed"
      ? Array.from(new Set([...state.completedNodeIds, nodeExecution.nodeId]))
      : state.completedNodeIds;

  const nodeOutputs = { ...state.nodeOutputs };

  if (
    (nodeExecution.status === "completed" ||
        nodeExecution.status === "awaiting_approval") &&
    nodeExecution.output !== undefined
    ) {
    nodeOutputs[nodeExecution.nodeId] = nodeExecution.output;
    }

  return {
    ...state,
    currentNodeId:
      nodeExecution.status === "running" ||
      nodeExecution.status === "retrying" ||
      nodeExecution.status === "awaiting_approval"
        ? nodeExecution.nodeId
        : null,
    completedNodeIds,
    nodeOutputs,
    nodeExecutions,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Records a non-fatal node error on a running workflow (e.g. failureStrategy = "continue").
 */
export function recordWorkflowExecutionError(
  state: WorkflowExecutionState,
  error: Omit<WorkflowExecutionError, "occurredAt">,
): WorkflowExecutionState {
  const occurredAt = new Date().toISOString();
  const recordedError: WorkflowExecutionError = {
    ...error,
    occurredAt,
  };

  return {
    ...state,
    lastError: recordedError,
    errors: [...state.errors, recordedError],
    updatedAt: occurredAt,
  };
}

/**
 * Transitions a running workflow execution into retrying status with error details.
 */
export function retryWorkflowExecution(
  state: WorkflowExecutionState,
  error: Omit<WorkflowExecutionError, "occurredAt">,
): WorkflowExecutionState {
  const retryingState = transitionWorkflowExecution(state, "retrying");
  const occurredAt = new Date().toISOString();
  const recordedError: WorkflowExecutionError = {
    ...error,
    occurredAt,
  };

  return {
    ...retryingState,
    lastError: recordedError,
    errors: [...state.errors, recordedError],
    updatedAt: occurredAt,
  };
}

/**
 * Prepares an interrupted, retrying, or recoverable failed workflow execution
 * for recovery without discarding completed node state.
 */
export function recoverWorkflowExecution(
  state: WorkflowExecutionState,
): WorkflowExecutionState {
  if (
    state.status === "completed" ||
    state.status === "cancelled"
  ) {
    throw new Error(
      `Cannot recover a workflow execution with status "${state.status}".`,
    );
  }

  if (
    state.status === "awaiting_approval" ||
    state.status === "waiting_for_clarification"
  ) {
    throw new Error(
      `Cannot recover a paused workflow execution with status "${state.status}".`,
    );
  }

  if (
    state.status === "failed" &&
    state.lastError &&
    state.lastError.recoverable === false
  ) {
    throw new Error(
      "Cannot recover a workflow execution that failed with a permanent error.",
    );
  }

  const now = new Date().toISOString();

  return {
    ...state,
    status: "running",
    startedAt: state.startedAt ?? now,
    completedAt: null,
    updatedAt: now,
  };
}

/**
 * Marks a running workflow execution as completed.
 */
export function completeWorkflowExecution(
  state: WorkflowExecutionState,
): WorkflowExecutionState {
  if (state.currentNodeId !== null) {
    throw new Error(
      "Cannot complete workflow while a node is still active.",
    );
  }

  return transitionWorkflowExecution(state, "completed");
}

/**
 * Records an execution error and marks the workflow as failed.
 */
export function failWorkflowExecution(
  state: WorkflowExecutionState,
  error: Omit<WorkflowExecutionError, "occurredAt">,
): WorkflowExecutionState {
  const failedState = transitionWorkflowExecution(state, "failed");
  const recordedError: WorkflowExecutionError = {
    ...error,
    occurredAt: new Date().toISOString(),
  };

  return {
    ...failedState,
    currentNodeId: null,
    lastError: recordedError,
    errors: [...state.errors, recordedError],
  };
}

