import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockGetWorkflowExecutionRecord,
  mockUpdateWorkflowExecutionRecord,
} = vi.hoisted(() => ({
  mockGetWorkflowExecutionRecord: vi.fn(),
  mockUpdateWorkflowExecutionRecord: vi.fn(),
}));

vi.mock("@/modules/workflows/persistence/workflow.repository", () => ({
  getWorkflowExecutionRecord: mockGetWorkflowExecutionRecord,
  updateWorkflowExecutionRecord: mockUpdateWorkflowExecutionRecord,
}));

vi.mock("./redis.connection", () => ({
  createRedisConnection: vi.fn(),
}));

vi.mock("@/modules/workflows/engine/workflow-engine", () => ({
  WorkflowEngine: vi.fn(),
}));

import type { WorkflowEngine } from "@/modules/workflows/engine/workflow-engine";
import { initializeWorkflowExecution } from "@/modules/workflows/engine/workflow-execution.service";
import { processWorkflowExecutionJob } from "./workflow-execution.worker";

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

describe("processWorkflowExecutionJob", () => {
  const userId = "550e8400-e29b-41d4-a716-446655440000";
  const conversationId = "550e8400-e29b-41d4-a716-446655440001";

  beforeEach(() => {
    vi.clearAllMocks();
    mockUpdateWorkflowExecutionRecord.mockResolvedValue(undefined);
  });

  it("executes a pending workflow and persists running and completed states", async () => {
    const initialized = initializeWorkflowExecution({
      workflow: validWorkflow,
      userId,
      conversationId,
    });

    mockGetWorkflowExecutionRecord.mockResolvedValue({
      id: initialized.state.executionId,
      status: "pending",
      workflow_definition: initialized.workflow,
      context: initialized.context,
      state: initialized.state,
      trigger_input: { email: "ada@example.com" },
    });

    const completedState = {
      ...initialized.state,
      status: "completed" as const,
      startedAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
    };

    const mockEngine = {
      start: vi.fn().mockImplementation(async ({ onProgress }) => {
        await onProgress?.({
          ...initialized.state,
          status: "running",
        });
        return completedState;
      }),
    } as unknown as WorkflowEngine;

    const result = await processWorkflowExecutionJob(
      {
        id: initialized.state.executionId,
        data: {
          executionId: initialized.state.executionId,
          workflowId: validWorkflow.id,
          workflowVersion: 1,
          userId,
          conversationId,
        },
      },
      mockEngine,
    );

    expect(result?.status).toBe("completed");
    expect(mockEngine.start).toHaveBeenCalledTimes(1);
    expect(mockUpdateWorkflowExecutionRecord).toHaveBeenCalledTimes(2);
    expect(mockUpdateWorkflowExecutionRecord.mock.calls[0][0].state.status).toBe(
      "running",
    );
    expect(mockUpdateWorkflowExecutionRecord.mock.calls[1][0].state.status).toBe(
      "completed",
    );
  });

  it("skips duplicate or already-started executions", async () => {
    const initialized = initializeWorkflowExecution({
      workflow: validWorkflow,
      userId,
      conversationId,
    });

    mockGetWorkflowExecutionRecord.mockResolvedValue({
      id: initialized.state.executionId,
      status: "completed",
      workflow_definition: initialized.workflow,
      context: initialized.context,
      state: { ...initialized.state, status: "completed" },
    });

    const mockEngine = {
      start: vi.fn(),
    } as unknown as WorkflowEngine;

    const result = await processWorkflowExecutionJob(
      {
        id: "exec-1",
        data: {
          executionId: "exec-1",
          workflowId: validWorkflow.id,
          workflowVersion: 1,
          userId,
          conversationId,
        },
      },
      mockEngine,
    );

    expect(result).toBeNull();
    expect(mockEngine.start).not.toHaveBeenCalled();
    expect(mockUpdateWorkflowExecutionRecord).not.toHaveBeenCalled();
  });

  it("persists failed state when engine execution throws", async () => {
    const initialized = initializeWorkflowExecution({
      workflow: validWorkflow,
      userId,
      conversationId,
    });

    mockGetWorkflowExecutionRecord.mockResolvedValue({
      id: initialized.state.executionId,
      status: "pending",
      workflow_definition: initialized.workflow,
      context: initialized.context,
      state: initialized.state,
      trigger_input: null,
    });

    const mockEngine = {
      start: vi.fn().mockRejectedValue(new Error("Boom")),
    } as unknown as WorkflowEngine;

    await expect(
      processWorkflowExecutionJob(
        {
          id: initialized.state.executionId,
          attemptsMade: 2,
          opts: { attempts: 3 },
          data: {
            executionId: initialized.state.executionId,
            workflowId: validWorkflow.id,
            workflowVersion: 1,
            userId,
            conversationId,
          },
        },
        mockEngine,
      ),
    ).rejects.toThrow("Boom");

    expect(mockUpdateWorkflowExecutionRecord).toHaveBeenCalledTimes(1);
    expect(mockUpdateWorkflowExecutionRecord.mock.calls[0][0].state.status).toBe(
      "failed",
    );
  });

  it("recovers running executions on BullMQ retry and supports resume mode", async () => {
    const initialized = initializeWorkflowExecution({
      workflow: validWorkflow,
      userId,
      conversationId,
    });

    const runningState = {
      ...initialized.state,
      status: "running" as const,
      startedAt: new Date().toISOString(),
    };

    mockGetWorkflowExecutionRecord.mockResolvedValue({
      id: initialized.state.executionId,
      status: "running",
      workflow_definition: initialized.workflow,
      context: initialized.context,
      state: runningState,
      trigger_input: null,
    });

    const completedState = {
      ...runningState,
      status: "completed" as const,
      completedAt: new Date().toISOString(),
    };

    const mockEngine = {
      recover: vi.fn().mockResolvedValue(completedState),
      resume: vi.fn().mockResolvedValue(completedState),
    } as unknown as WorkflowEngine;

    const recovered = await processWorkflowExecutionJob(
      {
        id: initialized.state.executionId,
        data: {
          executionId: initialized.state.executionId,
          workflowId: validWorkflow.id,
          workflowVersion: 1,
          userId,
          conversationId,
        },
      },
      mockEngine,
    );

    expect(recovered?.status).toBe("completed");
    expect(mockEngine.recover).toHaveBeenCalledTimes(1);

    mockGetWorkflowExecutionRecord.mockResolvedValue({
      id: initialized.state.executionId,
      status: "awaiting_approval",
      workflow_definition: initialized.workflow,
      context: initialized.context,
      state: { ...runningState, status: "awaiting_approval" },
      trigger_input: null,
    });

    const resumed = await processWorkflowExecutionJob(
      {
        id: `resume:${initialized.state.executionId}:appr-1`,
        data: {
          executionId: initialized.state.executionId,
          workflowId: validWorkflow.id,
          workflowVersion: 1,
          userId,
          conversationId,
          mode: "resume",
          approvalId: "appr-1",
        },
      },
      mockEngine,
    );

    expect(resumed?.status).toBe("completed");
    expect(mockEngine.resume).toHaveBeenCalledTimes(1);
  });
});
