import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockVerifySession,
  mockGetToolApproval,
  mockApproveToolCall,
  mockResumeAgentExecution,
} = vi.hoisted(() => ({
  mockVerifySession: vi.fn(),
  mockGetToolApproval: vi.fn(),
  mockApproveToolCall: vi.fn(),
  mockResumeAgentExecution: vi.fn(),
}));

vi.mock("@/lib/security/session", () => ({
  verifySession: mockVerifySession,
}));

vi.mock("@/modules/agents/services/tool-approval.service", () => ({
  getToolApproval: mockGetToolApproval,
  approveToolCall: mockApproveToolCall,
}));

vi.mock("@/modules/agents/services/agent-graph.service", () => ({
  resumeAgentExecution: mockResumeAgentExecution,
}));

import { POST } from "./route";

describe("POST /api/agents/approvals/[approvalId]/approve", () => {
  const approvalId = "approval-123";
  const userId = "user-123";

  const approval = {
    id: approvalId,
    conversation_id: "conversation-123",
    thread_id: "thread-123",
    status: "pending",
    expires_at: new Date(Date.now() + 60_000),
  };

  function createContext() {
    return {
      params: Promise.resolve({ approvalId }),
    };
  }

  beforeEach(() => {
    vi.clearAllMocks();

    mockVerifySession.mockResolvedValue(userId);
    mockGetToolApproval.mockResolvedValue({ ...approval });
    mockApproveToolCall.mockResolvedValue(true);
    mockResumeAgentExecution.mockResolvedValue({
      status: "completed",
    });
  });

  it("rejects unauthenticated requests", async () => {
    mockVerifySession.mockResolvedValue(null);

    const response = await POST(
      new Request("http://localhost"),
      createContext(),
    );

    expect(response.status).toBe(401);
    expect(mockGetToolApproval).not.toHaveBeenCalled();
  });

  it("returns 404 when the approval does not exist or belong to the user", async () => {
    mockGetToolApproval.mockResolvedValue(null);

    const response = await POST(
      new Request("http://localhost"),
      createContext(),
    );

    expect(response.status).toBe(404);
    expect(mockApproveToolCall).not.toHaveBeenCalled();
    expect(mockResumeAgentExecution).not.toHaveBeenCalled();
  });

  it("rejects approvals without a valid pending or approved state", async () => {
    mockGetToolApproval.mockResolvedValue({
      ...approval,
      status: "rejected",
    });

    const response = await POST(
      new Request("http://localhost"),
      createContext(),
    );

    expect(response.status).toBe(409);
    expect(mockResumeAgentExecution).not.toHaveBeenCalled();
  });

  it("rejects approvals without a checkpoint thread ID", async () => {
    mockGetToolApproval.mockResolvedValue({
      ...approval,
      thread_id: null,
    });

    const response = await POST(
      new Request("http://localhost"),
      createContext(),
    );

    expect(response.status).toBe(409);
    expect(mockApproveToolCall).not.toHaveBeenCalled();
  });

  it("rejects expired approvals", async () => {
    mockGetToolApproval.mockResolvedValue({
      ...approval,
      expires_at: new Date(Date.now() - 60_000),
    });

    const response = await POST(
      new Request("http://localhost"),
      createContext(),
    );

    expect(response.status).toBe(409);
    expect(mockApproveToolCall).not.toHaveBeenCalled();
  });

  it("approves the request and resumes its graph execution", async () => {
    const response = await POST(
      new Request("http://localhost"),
      createContext(),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      success: true,
      result: {
        status: "completed",
      },
    });

    expect(mockApproveToolCall).toHaveBeenCalledWith(approvalId, {
      userId,
      conversationId: approval.conversation_id,
    });

    expect(mockResumeAgentExecution).toHaveBeenCalledWith(
      approval.thread_id,
      approvalId,
      true,
    );
  });

  it("resumes an already-approved request without approving it again", async () => {
    mockGetToolApproval.mockResolvedValue({
      ...approval,
      status: "approved",
    });

    const response = await POST(
      new Request("http://localhost"),
      createContext(),
    );

    expect(response.status).toBe(200);
    expect(mockApproveToolCall).not.toHaveBeenCalled();

    expect(mockResumeAgentExecution).toHaveBeenCalledWith(
      approval.thread_id,
      approvalId,
      true,
    );
  });

  it("does not resume when approval cannot be updated", async () => {
    mockApproveToolCall.mockResolvedValue(false);
    mockGetToolApproval
      .mockResolvedValueOnce({ ...approval })
      .mockResolvedValueOnce({
        ...approval,
        status: "rejected",
      });

    const response = await POST(
      new Request("http://localhost"),
      createContext(),
    );

    expect(response.status).toBe(409);
    expect(mockResumeAgentExecution).not.toHaveBeenCalled();
  });

  it("returns 500 when graph resumption fails", async () => {
    mockResumeAgentExecution.mockRejectedValue(
      new Error("Checkpoint resume failed"),
    );

    const response = await POST(
      new Request("http://localhost"),
      createContext(),
    );

    expect(response.status).toBe(500);
  });
});