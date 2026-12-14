import { describe, expect, it, vi, beforeEach } from "vitest";
import * as session from "@/lib/security/session";
import * as approvalService from "@/modules/agents/services/tool-approval.service";
import { GET } from "./route";

describe("GET /api/approvals", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    vi.spyOn(session, "verifySession").mockResolvedValue(null);
    const res = await GET();
    expect(res.status).toBe(401);
  });

  it("returns pending approvals for authenticated user", async () => {
    vi.spyOn(session, "verifySession").mockResolvedValue("user-1");
    vi.spyOn(approvalService, "listPendingApprovals").mockResolvedValue([
      {
        id: "app-1",
        toolCallId: "tc-1",
        toolName: "gmail_send_email",
        status: "pending",
        conversationId: "conv-1",
        threadId: null,
        preview: { toolName: "gmail_send_email" },
        expiresAt: new Date(Date.now() + 60000).toISOString(),
        createdAt: new Date().toISOString(),
        source: "workflow",
        executionId: "exec-1",
        workflowId: "wf-1",
        workflowName: "Send Invoice",
        nodeId: "node-2",
      },
    ]);

    const res = await GET();
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      success: boolean;
      approvals: Array<{ id: string }>;
    };
    expect(data.success).toBe(true);
    expect(data.approvals).toHaveLength(1);
    expect(data.approvals[0]?.id).toBe("app-1");
  });
});
