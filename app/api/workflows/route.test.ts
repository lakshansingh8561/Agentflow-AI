import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockVerifySession, mockListWorkflows, mockSaveWorkflow } = vi.hoisted(
  () => ({
    mockVerifySession: vi.fn(),
    mockListWorkflows: vi.fn(),
    mockSaveWorkflow: vi.fn(),
  }),
);

vi.mock("@/lib/security/session", () => ({
  verifySession: mockVerifySession,
}));

vi.mock("@/modules/workflows/persistence/workflow.repository", () => ({
  listWorkflowDefinitions: mockListWorkflows,
  saveWorkflowDefinition: mockSaveWorkflow,
}));

import { GET, POST } from "./route";

describe("/api/workflows", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated on GET", async () => {
    mockVerifySession.mockResolvedValue(null);
    const req = new NextRequest("http://localhost:3000/api/workflows");
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it("lists workflows for authenticated user", async () => {
    mockVerifySession.mockResolvedValue("user-1");
    mockListWorkflows.mockResolvedValue([{ id: "wf-1", name: "Demo" }]);

    const req = new NextRequest(
      "http://localhost:3000/api/workflows?status=draft",
    );
    const res = await GET(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.workflows).toHaveLength(1);
    expect(mockListWorkflows).toHaveBeenCalledWith({
      userId: "user-1",
      workspaceId: undefined,
      status: "draft",
      search: undefined,
    });
  });

  it("validates and saves workflow on POST", async () => {
    mockVerifySession.mockResolvedValue("user-1");
    const validWorkflow = {
      id: "wf-new",
      name: "New Flow",
      version: 1,
      status: "draft",
      settings: {},
      nodes: [
        {
          id: "t1",
          name: "Trigger",
          type: "trigger",
          config: { triggerType: "manual" },
        },
      ],
      edges: [],
    };
    mockSaveWorkflow.mockResolvedValue(validWorkflow);

    const req = new NextRequest("http://localhost:3000/api/workflows", {
      method: "POST",
      body: JSON.stringify({ workflow: validWorkflow }),
      headers: { "Content-Type": "application/json" },
    });

    const res = await POST(req);
    expect(res.status).toBe(201);
    expect(mockSaveWorkflow).toHaveBeenCalledTimes(1);
  });
});
