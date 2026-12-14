import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockVerifySession,
  mockGetWorkflowExecutionRecord,
  mockUpdateWorkflowExecutionRecord,
  mockEnqueueWorkflowRecoveryJob,
} = vi.hoisted(() => ({
  mockVerifySession: vi.fn(),
  mockGetWorkflowExecutionRecord: vi.fn(),
  mockUpdateWorkflowExecutionRecord: vi.fn(),
  mockEnqueueWorkflowRecoveryJob: vi.fn(),
}));

vi.mock("@/lib/security/session", () => ({
  verifySession: mockVerifySession,
}));

vi.mock("@/modules/workflows/persistence/workflow.repository", () => ({
  getWorkflowExecutionRecord: mockGetWorkflowExecutionRecord,
  updateWorkflowExecutionRecord: mockUpdateWorkflowExecutionRecord,
}));

vi.mock("@/modules/workflows/queue/workflow-execution.queue", () => ({
  enqueueWorkflowRecoveryJob: mockEnqueueWorkflowRecoveryJob,
}));

import { POST } from "./route";

describe("POST /api/workflows/executions/[executionId]/recover", () => {
  const userId = "550e8400-e29b-41d4-a716-446655440000";

  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifySession.mockResolvedValue(userId);
    mockUpdateWorkflowExecutionRecord.mockResolvedValue(undefined);
    mockEnqueueWorkflowRecoveryJob.mockResolvedValue("recover:exec-1:123");
  });

  it("returns 409 when execution failed permanently", async () => {
    mockGetWorkflowExecutionRecord.mockResolvedValue({
      id: "exec-1",
      status: "failed",
      context: { executionId: "exec-1", userId },
      state: {
        executionId: "exec-1",
        userId,
        status: "failed",
        lastError: {
          code: "PERMANENT",
          message: "Bad input",
          recoverable: false,
          occurredAt: new Date().toISOString(),
        },
      },
    });

    const response = await POST(
      new Request("http://localhost/api/workflows/executions/exec-1/recover", {
        method: "POST",
      }),
      { params: Promise.resolve({ executionId: "exec-1" }) },
    );

    expect(response.status).toBe(409);
  });

  it("transitions recoverable execution to running and enqueues recovery job", async () => {
    mockGetWorkflowExecutionRecord.mockResolvedValue({
      id: "exec-1",
      workflow_id: "wf-1",
      workflow_version: 1,
      conversation_id: "conv-1",
      status: "retrying",
      trigger_input: { ok: true },
      context: { executionId: "exec-1", userId },
      state: {
        executionId: "exec-1",
        userId,
        status: "retrying",
        startedAt: new Date().toISOString(),
        completedAt: null,
        updatedAt: new Date().toISOString(),
      },
    });

    const response = await POST(
      new Request("http://localhost/api/workflows/executions/exec-1/recover", {
        method: "POST",
      }),
      { params: Promise.resolve({ executionId: "exec-1" }) },
    );

    expect(response.status).toBe(202);
    const json = await response.json();
    expect(json.status).toBe("running");
    expect(mockUpdateWorkflowExecutionRecord).toHaveBeenCalledTimes(1);
    expect(mockEnqueueWorkflowRecoveryJob).toHaveBeenCalledTimes(1);
  });
});
