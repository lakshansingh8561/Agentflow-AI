import { NextResponse } from "next/server";

import { verifySession } from "@/lib/security/session";
import { getWorkflowExecutionWithNodes } from "@/modules/workflows/persistence/workflow.repository";
import { getWorkflowJobStatus } from "@/modules/workflows/queue/workflow-execution.queue";

interface RouteContext {
  params: Promise<{ executionId: string }>;
}

export async function GET(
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
    const record = await getWorkflowExecutionWithNodes(executionId, userId);

    if (!record) {
      return NextResponse.json(
        { success: false, error: "Workflow execution not found" },
        { status: 404 },
      );
    }

    const queue = await getWorkflowJobStatus(executionId).catch(() => null);

    return NextResponse.json({
      success: true,
      execution: {
        id: record.id,
        workflowId: record.workflow_id,
        workflowVersion: record.workflow_version,
        status: record.status,
        state: record.state,
        startedAt: record.started_at,
        completedAt: record.completed_at,
        createdAt: record.created_at,
        updatedAt: record.updated_at,
      },
      nodeExecutions: record.node_executions,
      queue,
    });
  } catch (error) {
    console.error("Failed to fetch workflow execution status:", error);

    return NextResponse.json(
      { success: false, error: "Failed to fetch workflow execution status" },
      { status: 500 },
    );
  }
}
