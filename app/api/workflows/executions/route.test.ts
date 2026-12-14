import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockVerifySession, mockListWorkflowExecutions } = vi.hoisted(() => ({
  mockVerifySession: vi.fn(),
  mockListWorkflowExecutions: vi.fn(),
}));

vi.mock("@/lib/security/session", () => ({
  verifySession: mockVerifySession,
}));

vi.mock("@/modules/workflows/persistence/workflow.repository", () => ({
  listWorkflowExecutions: mockListWorkflowExecutions,
}));

import { GET } from "./route";

describe("GET /api/workflows/executions", () => {
  const userId = "550e8400-e29b-41d4-a716-446655440000";

  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifySession.mockResolvedValue(userId);
    mockListWorkflowExecutions.mockResolvedValue({
      items: [{ id: "exec-1", status: "completed" }],
      total: 1,
      limit: 20,
      offset: 0,
    });
  });

  it("returns 401 when unauthenticated", async () => {
    mockVerifySession.mockResolvedValue(null);

    const response = await GET(
      new Request("http://localhost/api/workflows/executions"),
    );

    expect(response.status).toBe(401);
  });

  it("returns 400 on invalid status filter", async () => {
    const response = await GET(
      new Request("http://localhost/api/workflows/executions?status=bogus"),
    );

    expect(response.status).toBe(400);
  });

  it("returns paginated execution history", async () => {
    const response = await GET(
      new Request(
        "http://localhost/api/workflows/executions?workflowId=wf-1&status=completed&limit=10&offset=0",
      ),
    );

    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.success).toBe(true);
    expect(json.executions).toHaveLength(1);
    expect(json.pagination.total).toBe(1);
    expect(mockListWorkflowExecutions).toHaveBeenCalledWith({
      userId,
      workflowId: "wf-1",
      conversationId: undefined,
      status: "completed",
      limit: 10,
      offset: 0,
    });
  });
});
