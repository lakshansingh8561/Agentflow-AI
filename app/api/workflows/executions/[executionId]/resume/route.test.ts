import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockVerifySession,
  mockGetWorkflowExecutionRecord,
  mockEnqueueWorkflowResumeJob,
  mockGetToolApproval,
  mockApproveToolCall,
} = vi.hoisted(() => ({
  mockVerifySession: vi.fn(),
  mockGetWorkflowExecutionRecord: vi.fn(),
  mockEnqueueWorkflowResumeJob: vi.fn(),
  mockGetToolApproval: vi.fn(),
  mockApproveToolCall: vi.fn(),
}));

vi.mock("@/lib/security/session", () => ({
  verifySession: mockVerifySession,
}));

vi.mock("@/modules/workflows/persistence/workflow.repository", () => ({
  getWorkflowExecutionRecord: mockGetWorkflowExecutionRecord,
}));

vi.mock("@/modules/workflows/queue/workflow-execution.queue", () => ({
  enqueueWorkflowResumeJob: mockEnqueueWorkflowResumeJob,
}));

vi.mock("@/modules/agents/services/tool-approval.service", () => ({
  getToolApproval: mockGetToolApproval,
  approveToolCall: mockApproveToolCall,
}));

import { POST } from "./route";

describe("POST /api/workflows/executions/[executionId]/resume", () => {
  const userId = "550e8400-e29b-41d4-a716-446655440000";

  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifySession.mockResolvedValue(userId);
    mockEnqueueWorkflowResumeJob.mockResolvedValue("resume:exec-1:appr-1");
    mockGetToolApproval.mockResolvedValue({ status: "pending" });
    mockApproveToolCall.mockResolvedValue(true);
  });

  it("returns 409 when execution is not awaiting the given approval", async () => {
    mockGetWorkflowExecutionRecord.mockResolvedValue({
      id: "exec-1",
      status: "running",
      state: { pendingApproval: null },
    });

    const response = await POST(
      new Request("http://localhost/api/workflows/executions/exec-1/resume", {
        method: "POST",
        body: JSON.stringify({ approvalId: "appr-1" }),
      }),
      { params: Promise.resolve({ executionId: "exec-1" }) },
    );

    expect(response.status).toBe(409);
  });

  it("enqueues resume job and returns 202 when awaiting matching approval", async () => {
    mockGetWorkflowExecutionRecord.mockResolvedValue({
      id: "exec-1",
      workflow_id: "wf-1",
      workflow_version: 1,
      conversation_id: "conv-1",
      status: "awaiting_approval",
      state: {
        pendingApproval: {
          source: "approval",
          approvalId: "appr-1",
          nodeId: "approval-1",
          toolCallId: "tc-1",
        },
      },
    });

    const response = await POST(
      new Request("http://localhost/api/workflows/executions/exec-1/resume", {
        method: "POST",
        body: JSON.stringify({ approvalId: "appr-1" }),
      }),
      { params: Promise.resolve({ executionId: "exec-1" }) },
    );

    expect(response.status).toBe(202);
    const json = await response.json();
    expect(json.jobId).toBe("resume:exec-1:appr-1");
    expect(mockEnqueueWorkflowResumeJob).toHaveBeenCalledTimes(1);
  });
});
