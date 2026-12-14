import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockVerifySession,
  mockGetWorkflowDefinition,
  mockCreateWorkflowExecutionRecord,
  mockEnqueueWorkflowExecutionJob,
} = vi.hoisted(() => ({
  mockVerifySession: vi.fn(),
  mockGetWorkflowDefinition: vi.fn(),
  mockCreateWorkflowExecutionRecord: vi.fn(),
  mockEnqueueWorkflowExecutionJob: vi.fn(),
}));

vi.mock("@/lib/security/session", () => ({
  verifySession: mockVerifySession,
}));

vi.mock("@/modules/workflows/persistence/workflow.repository", () => ({
  getWorkflowDefinition: mockGetWorkflowDefinition,
  createWorkflowExecutionRecord: mockCreateWorkflowExecutionRecord,
}));

vi.mock("@/modules/workflows/queue/workflow-execution.queue", () => ({
  enqueueWorkflowExecutionJob: mockEnqueueWorkflowExecutionJob,
}));

import { POST } from "./route";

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

describe("POST /api/workflows/[workflowId]/execute", () => {
  const userId = "550e8400-e29b-41d4-a716-446655440000";
  const conversationId = "550e8400-e29b-41d4-a716-446655440001";

  function createContext(workflowId = "customer-registration") {
    return {
      params: Promise.resolve({ workflowId }),
    };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifySession.mockResolvedValue(userId);
    mockGetWorkflowDefinition.mockResolvedValue(validWorkflow);
    mockCreateWorkflowExecutionRecord.mockResolvedValue(undefined);
    mockEnqueueWorkflowExecutionJob.mockResolvedValue("exec-123");
  });

  it("returns 401 when unauthenticated", async () => {
    mockVerifySession.mockResolvedValue(null);

    const request = new Request("http://localhost/api/workflows/wf-1/execute", {
      method: "POST",
      body: JSON.stringify({ conversationId }),
    });

    const response = await POST(request, createContext("wf-1"));
    expect(response.status).toBe(401);
  });

  it("returns 404 when workflow is not found", async () => {
    mockGetWorkflowDefinition.mockResolvedValue(null);

    const request = new Request("http://localhost/api/workflows/wf-1/execute", {
      method: "POST",
      body: JSON.stringify({ conversationId }),
    });

    const response = await POST(request, createContext("wf-1"));
    expect(response.status).toBe(404);
  });

  it("creates execution record, enqueues job, and returns 202", async () => {
    const request = new Request(
      "http://localhost/api/workflows/customer-registration/execute",
      {
        method: "POST",
        body: JSON.stringify({
          conversationId,
          triggerInput: { source: "api" },
        }),
      },
    );

    const response = await POST(request, createContext());
    const data = await response.json();

    expect(response.status).toBe(202);
    expect(data.success).toBe(true);
    expect(data.status).toBe("pending");
    expect(typeof data.executionId).toBe("string");
    expect(mockCreateWorkflowExecutionRecord).toHaveBeenCalledTimes(1);
    expect(mockEnqueueWorkflowExecutionJob).toHaveBeenCalledWith(
      expect.objectContaining({
        executionId: data.executionId,
        workflowId: "customer-registration",
        workflowVersion: 1,
        userId,
        conversationId,
        triggerInput: { source: "api" },
      }),
    );
  });
});
