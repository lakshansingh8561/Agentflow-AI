import { NextResponse } from "next/server";

import { verifySession } from "@/lib/security/session";
import { recoverWorkflowExecution } from "@/modules/workflows/engine/workflow-execution.service";
import type { WorkflowExecutionContext } from "@/modules/workflows/execution/execution.context";
import type { WorkflowExecutionState } from "@/modules/workflows/execution/execution.types";
import {
  getWorkflowExecutionRecord,
  updateWorkflowExecutionRecord,
} from "@/modules/workflows/persistence/workflow.repository";
import { enqueueWorkflowRecoveryJob } from "@/modules/workflows/queue/workflow-execution.queue";

interface RouteContext {
  params: Promise<{ executionId: string }>;
}

export async function POST(_request: Request, { params }: RouteContext) {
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

    const recoveredState = recoverWorkflowExecution(state);

    await updateWorkflowExecutionRecord({
      executionId,
      userId,
      context,
      state: recoveredState,
    });

    const jobId = await enqueueWorkflowRecoveryJob({
      executionId,
      workflowId: record.workflow_id,
      workflowVersion: record.workflow_version,
      userId,
      conversationId: record.conversation_id,
      ...(record.trigger_input !== null && record.trigger_input !== undefined
        ? { triggerInput: record.trigger_input }
        : {}),
    });

    return NextResponse.json(
      {
        success: true,
        executionId,
        jobId,
        status: recoveredState.status,
      },
      { status: 202 },
    );
  } catch (error) {
    console.error("Failed to recover workflow execution:", error);

    const message =
      error instanceof Error
        ? error.message
        : "Failed to recover workflow execution";

    const status = message.includes("Cannot recover") ? 409 : 500;

    return NextResponse.json(
      { success: false, error: message },
      { status },
    );
  }
}
