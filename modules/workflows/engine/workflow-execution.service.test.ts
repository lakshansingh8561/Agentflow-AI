
import { describe, expect, it } from "vitest";

import {
  completeWorkflowExecution,
  failWorkflowExecution,
  initializeWorkflowExecution,
  startWorkflowExecution,
  updateWorkflowExecutionProgress,
} from "./workflow-execution.service";

const validWorkflow = {
  id: "customer-registration",
  name: "New Customer Registration",
  version: 1,
  status: "published" as const,
  nodes: [
    {
      id: "trigger-1",
      type: "trigger" as const,
      name: "New Customer Trigger",
      config: {
        triggerType: "event" as const,
        eventName: "customer.created",
      },
    },
  ],
  edges: [],
  settings: {
    executionTimeoutMs: 120000,
    maxRetries: 2,
    failureStrategy: "stop" as const,
  },
};

const validInput = {
  workflow: validWorkflow,
  userId: "550e8400-e29b-41d4-a716-446655440000",
  conversationId: "550e8400-e29b-41d4-a716-446655440001",
};

describe("initializeWorkflowExecution", () => {
  it("should initialize a published workflow", () => {
    const result = initializeWorkflowExecution(validInput);

    expect(result.workflow.id).toBe(validWorkflow.id);
    expect(result.state.status).toBe("pending");
    expect(result.state.workflowId).toBe(validWorkflow.id);
    expect(result.state.workflowVersion).toBe(1);
    expect(result.state.userId).toBe(validInput.userId);
  });

  it("should generate a unique execution ID", () => {
    const first = initializeWorkflowExecution(validInput);
    const second = initializeWorkflowExecution(validInput);

    expect(first.state.executionId).toBeDefined();
    expect(first.state.executionId).not.toBe(second.state.executionId);
  });

  it("should initialize an empty execution state", () => {
    const { state } = initializeWorkflowExecution(validInput);

    expect(state.currentNodeId).toBeNull();
    expect(state.completedNodeIds).toEqual([]);
    expect(state.nodeOutputs).toEqual({});
    expect(state.nodeExecutions).toEqual([]);
    expect(state.pendingApproval).toBeNull();
    expect(state.errors).toEqual([]);
    expect(state.completedAt).toBeNull();
  });

  it("should initialize the execution context", () => {
    const result = initializeWorkflowExecution({
      ...validInput,
      threadId: "thread-123",
      variables: {
        customerId: "customer-123",
      },
    });

    expect(result.context.executionId).toBe(result.state.executionId);
    expect(result.context.workflowId).toBe(validWorkflow.id);
    expect(result.context.conversationId).toBe(validInput.conversationId);
    expect(result.context.threadId).toBe("thread-123");
    expect(result.context.variables).toEqual({
      customerId: "customer-123",
    });
  });

  it("should default variables to an empty object", () => {
    const result = initializeWorkflowExecution(validInput);

    expect(result.context.variables).toEqual({});
  });

  it("should reject an invalid workflow definition", () => {
    expect(() =>
      initializeWorkflowExecution({
        ...validInput,
        workflow: {
          ...validWorkflow,
          version: 0,
        },
      }),
    ).toThrow("Invalid workflow definition");
  });

  it("should reject draft workflows", () => {
    expect(() =>
      initializeWorkflowExecution({
        ...validInput,
        workflow: {
          ...validWorkflow,
          status: "draft",
        },
      }),
    ).toThrow("Only published workflows can be executed");
  });

  it("should reject archived workflows", () => {
    expect(() =>
      initializeWorkflowExecution({
        ...validInput,
        workflow: {
          ...validWorkflow,
          status: "archived",
        },
      }),
    ).toThrow("Only published workflows can be executed");
  });

  it("should initialize execution without starting it", () => {
    const { state } = initializeWorkflowExecution(validInput);

    expect(state.status).toBe("pending");
    expect(state.startedAt).toBeNull();
    });

    it("should start a pending workflow execution", () => {
    const { state } = initializeWorkflowExecution(validInput);

    const started = startWorkflowExecution(state);

    expect(started.status).toBe("running");
    expect(started.startedAt).toBeDefined();
    expect(started.completedAt).toBeNull();
  });


it("should record a running node", () => {
  const { state } = initializeWorkflowExecution(validInput);
  const started = startWorkflowExecution(state);

  const updated = updateWorkflowExecutionProgress(started, {
    nodeId: "trigger-1",
    nodeType: "trigger",
    status: "running",
    attempts: 1,
  });

  expect(updated.currentNodeId).toBe("trigger-1");
  expect(updated.nodeExecutions).toHaveLength(1);
});

it("should record completed node output", () => {
  const { state } = initializeWorkflowExecution(validInput);
  const started = startWorkflowExecution(state);

  const updated = updateWorkflowExecutionProgress(started, {
    nodeId: "trigger-1",
    nodeType: "trigger",
    status: "completed",
    attempts: 1,
    output: { eventName: "customer.created" },
  });

  expect(updated.currentNodeId).toBeNull();
  expect(updated.completedNodeIds).toContain("trigger-1");
  expect(updated.nodeOutputs["trigger-1"]).toEqual({
    eventName: "customer.created",
  });
});

it("should preserve node output while awaiting approval", () => {
  const started = startWorkflowExecution(
    initializeWorkflowExecution(validInput).state,
  );

  const approvalOutput = {
    approvalId: "550e8400-e29b-41d4-a716-446655440000",
    toolCallId: "tool-call-123",
    status: "pending",
  };

  const updated = updateWorkflowExecutionProgress(started, {
    nodeId: "approval-1",
    nodeType: "approval",
    status: "awaiting_approval",
    attempts: 1,
    output: approvalOutput,
  });

  expect(updated.currentNodeId).toBe("approval-1");
  expect(updated.completedNodeIds).not.toContain("approval-1");
  expect(updated.nodeOutputs["approval-1"]).toEqual(approvalOutput);
});

it("should reject progress updates for non-running executions", () => {
  const { state } = initializeWorkflowExecution(validInput);

  expect(() =>
    updateWorkflowExecutionProgress(state, {
      nodeId: "trigger-1",
      nodeType: "trigger",
      status: "running",
      attempts: 1,
    }),
  ).toThrow("Cannot update workflow progress");
});

it("should complete a workflow execution", () => {
  const { state } = initializeWorkflowExecution(validInput);
  const started = startWorkflowExecution(state);
  const completed = completeWorkflowExecution(started);

  expect(completed.status).toBe("completed");
  expect(completed.completedAt).toBeDefined();
});

it("should reject completion while a node is active", () => {
  const { state } = initializeWorkflowExecution(validInput);
  const started = startWorkflowExecution(state);

  const updated = updateWorkflowExecutionProgress(started, {
    nodeId: "trigger-1",
    nodeType: "trigger",
    status: "running",
    attempts: 1,
  });

  expect(() => completeWorkflowExecution(updated)).toThrow(
    "Cannot complete workflow while a node is still active",
  );
});

it("should record an error when workflow execution fails", () => {
  const { state } = initializeWorkflowExecution(validInput);
  const started = startWorkflowExecution(state);

  const failed = failWorkflowExecution(started, {
    code: "NODE_EXECUTION_FAILED",
    message: "Trigger execution failed.",
    nodeId: "trigger-1",
    recoverable: false,
  });

  expect(failed.status).toBe("failed");
  expect(failed.errors).toHaveLength(1);
  expect(failed.errors[0].code).toBe("NODE_EXECUTION_FAILED");
  expect(failed.errors[0].occurredAt).toBeDefined();
  expect(failed.completedAt).toBeDefined();
});

it("should reject updates after workflow completion", () => {
  const { state } = initializeWorkflowExecution(validInput);
  const completed = completeWorkflowExecution(
    startWorkflowExecution(state),
  );

  expect(() =>
    updateWorkflowExecutionProgress(completed, {
      nodeId: "trigger-1",
      nodeType: "trigger",
      status: "running",
      attempts: 1,
    }),
  ).toThrow("Cannot update workflow progress");
});

it("should reject overwriting a completed node execution", () => {
  const { state } = initializeWorkflowExecution(validInput);
  const started = startWorkflowExecution(state);

  const completed = updateWorkflowExecutionProgress(started, {
    nodeId: "trigger-1",
    nodeType: "trigger",
    status: "completed",
    attempts: 1,
  });

  expect(() =>
    updateWorkflowExecutionProgress(completed, {
      nodeId: "trigger-1",
      nodeType: "trigger",
      status: "running",
      attempts: 2,
    }),
  ).toThrow("Cannot overwrite a completed node execution");
});

});
