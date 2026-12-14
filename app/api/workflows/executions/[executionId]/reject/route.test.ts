import { describe, expect, it, vi, beforeEach } from "vitest";
import * as session from "@/lib/security/session";
import * as approvalService from "@/modules/agents/services/tool-approval.service";
import * as workflowRepo from "@/modules/workflows/persistence/workflow.repository";
import { POST } from "./route";

describe("POST /api/workflows/executions/[executionId]/reject", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects a pending workflow approval and transitions execution to cancelled", async () => {
    vi.spyOn(session, "verifySession").mockResolvedValue("user-1");
    vi.spyOn(workflowRepo, "getWorkflowExecutionRecord").mockResolvedValue({
      id: "exec-1",
      workflow_id: "wf-1",
      workflow_version: 1,
      user_id: "user-1",
      conversation_id: "conv-1",
      status: "awaiting_approval",
      context: {
        executionId: "exec-1",
        workflowId: "wf-1",
        workflowVersion: 1,
        userId: "user-1",
        conversationId: "conv-1",
        variables: {},
      },
      state: {
        executionId: "exec-1",
        workflowId: "wf-1",
        workflowVersion: 1,
        userId: "user-1",
        status: "awaiting_approval",
        currentNodeId: "node-2",
        completedNodeIds: ["node-1"],
        nodeOutputs: {},
        nodeExecutions: [],
        pendingApproval: {
          source: "action",
          approvalId: "app-1",
          nodeId: "node-2",
          toolCallId: "tc-1",
        },
        errors: [],
        startedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        completedAt: null,
      },
    } as never);

    vi.spyOn(approvalService, "getToolApproval").mockResolvedValue({
      id: "app-1",
      status: "pending",
    } as never);
    const rejectSpy = vi
      .spyOn(approvalService, "rejectToolCall")
      .mockResolvedValue({ id: "app-1", status: "rejected" } as never);
    const updateSpy = vi
      .spyOn(workflowRepo, "updateWorkflowExecutionRecord")
      .mockResolvedValue({} as never);

    const req = new Request("http://localhost/api/workflows/executions/exec-1/reject", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ approvalId: "app-1", reason: "Wrong recipient" }),
    });

    const res = await POST(req, {
      params: Promise.resolve({ executionId: "exec-1" }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; status: string };
    expect(body.success).toBe(true);
    expect(body.status).toBe("cancelled");
    expect(rejectSpy).toHaveBeenCalledTimes(1);
    expect(updateSpy).toHaveBeenCalledTimes(1);
  });
});
