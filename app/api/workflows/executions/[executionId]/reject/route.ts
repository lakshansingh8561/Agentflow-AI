import { NextResponse } from "next/server";

import { verifySession } from "@/lib/security/session";
import {
  getToolApproval,
  rejectToolCall,
} from "@/modules/agents/services/tool-approval.service";
import { transitionWorkflowExecution } from "@/modules/workflows/engine/workflow-execution.service";
import type { WorkflowExecutionContext } from "@/modules/workflows/execution/execution.context";
import type { WorkflowExecutionState } from "@/modules/workflows/execution/execution.types";
import {
  getWorkflowExecutionRecord,
  updateWorkflowExecutionRecord,
} from "@/modules/workflows/persistence/workflow.repository";

interface RouteContext {
  params: Promise<{ executionId: string }>;
}

interface RejectExecutionRequestBody {
  approvalId?: unknown;
  reason?: unknown;
}

export async function POST(request: Request, { params }: RouteContext) {
  try {
    const userId = await verifySession();
    if (!userId) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const { executionId } = await params;
    const body = (await request
      .json()
      .catch(() => ({}))) as RejectExecutionRequestBody;

    if (
      typeof body.approvalId !== "string" ||
      body.approvalId.trim().length === 0
    ) {
      return NextResponse.json(
        { success: false, error: "approvalId is required" },
        { status: 400 },
      );
    }

    const record = await getWorkflowExecutionRecord(executionId, userId);
    if (!record) {
      return NextResponse.json(
        { success: false, error: "Workflow execution not found" },
        { status: 404 },
      );
    }

    const state = record.state as unknown as WorkflowExecutionState;
    if (
      record.status !== "awaiting_approval" ||
      !state.pendingApproval ||
      state.pendingApproval.approvalId !== body.approvalId
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "Workflow execution is not awaiting this approval",
        },
        { status: 409 },
      );
    }

    const approval = await getToolApproval(body.approvalId, userId);
    if (approval && approval.status === "pending") {
      await rejectToolCall(body.approvalId, {
        userId,
        conversationId: record.conversation_id,
      });
    }

    const reason =
      typeof body.reason === "string" && body.reason.trim().length > 0
        ? body.reason.trim()
        : "Rejected by human reviewer.";

    const nextState: WorkflowExecutionState = {
      ...transitionWorkflowExecution(state, "cancelled"),
      pendingApproval: null,
      errors: [
        ...state.errors,
        {
          code: "APPROVAL_REJECTED",
          message: reason,
          nodeId: state.pendingApproval.nodeId,
          recoverable: false,
          occurredAt: new Date().toISOString(),
        },
      ],
    };

    const context = record.context as unknown as WorkflowExecutionContext;
    await updateWorkflowExecutionRecord({
      executionId,
      userId,
      context,
      state: nextState,
    });

    return NextResponse.json({
      success: true,
      executionId,
      status: nextState.status,
    });
  } catch (error) {
    console.error("Failed to reject workflow approval:", error);
    return NextResponse.json(
      { success: false, error: "Failed to reject workflow approval" },
      { status: 500 },
    );
  }
}
