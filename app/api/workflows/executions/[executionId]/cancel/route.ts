import { NextResponse } from "next/server";

import { verifySession } from "@/lib/security/session";
import { WorkflowEngine } from "@/modules/workflows/engine/workflow-engine";
import type { WorkflowExecutionContext } from "@/modules/workflows/execution/execution.context";
import type { WorkflowExecutionState } from "@/modules/workflows/execution/execution.types";
import {
  getWorkflowExecutionRecord,
  updateWorkflowExecutionRecord,
} from "@/modules/workflows/persistence/workflow.repository";
import { removeWorkflowJob } from "@/modules/workflows/queue/workflow-execution.queue";

interface RouteContext {
  params: Promise<{ executionId: string }>;
}

export async function POST(
  _request: Request,
  { params }: RouteContext,
) {
  try {
    const userId = await verifySession();

    if (!userId) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const { executionId } = await params;
    const record = await getWorkflowExecutionRecord(executionId, userId);

    if (!record) {
      return NextResponse.json(
        { success: false, error: "Workflow execution not found" },
        { status: 404 },
      );
    }

    const state = record.state as unknown as WorkflowExecutionState;
    const context = record.context as unknown as WorkflowExecutionContext;

    const engine = new WorkflowEngine();
    const cancelledState = await engine.cancel(state);

    await updateWorkflowExecutionRecord({
      executionId,
      userId,
      context,
      state: cancelledState,
    });

    await removeWorkflowJob(executionId).catch(() => false);

    return NextResponse.json({
      success: true,
      executionId,
      status: cancelledState.status,
    });
  } catch (error) {
    console.error("Failed to cancel workflow execution:", error);

    const message =
      error instanceof Error
        ? error.message
        : "Failed to cancel workflow execution";

    const status = message.includes("Cannot cancel") ? 409 : 500;

    return NextResponse.json(
      { success: false, error: message },
      { status },
    );
  }
}
