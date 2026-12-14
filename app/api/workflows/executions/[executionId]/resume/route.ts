import { NextResponse } from "next/server";

import { verifySession } from "@/lib/security/session";
import {
  approveToolCall,
  getToolApproval,
} from "@/modules/agents/services/tool-approval.service";
import type { WorkflowExecutionState } from "@/modules/workflows/execution/execution.types";
import { getWorkflowExecutionRecord } from "@/modules/workflows/persistence/workflow.repository";
import { enqueueWorkflowResumeJob } from "@/modules/workflows/queue/workflow-execution.queue";

interface RouteContext {
  params: Promise<{ executionId: string }>;
}

interface ResumeExecutionRequestBody {
  approvalId?: unknown;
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
      .catch(() => ({}))) as ResumeExecutionRequestBody;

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
      await approveToolCall(body.approvalId, {
        userId,
        conversationId: record.conversation_id,
      });
    }

    const jobId = await enqueueWorkflowResumeJob({
      executionId,
      workflowId: record.workflow_id,
      workflowVersion: record.workflow_version,
      userId,
      conversationId: record.conversation_id,
      approvalId: body.approvalId,
    });

    return NextResponse.json(
      {
        success: true,
        executionId,
        jobId,
        status: record.status,
      },
      { status: 202 },
    );
  } catch (error) {
    console.error("Failed to enqueue workflow resume:", error);

    return NextResponse.json(
      { success: false, error: "Failed to enqueue workflow resume" },
      { status: 500 },
    );
  }
}
