import { NextResponse } from "next/server";

import { verifySession } from "@/lib/security/session";
import type { WorkflowExecutionStatus } from "@/modules/workflows/execution/execution.types";
import { listWorkflowExecutions } from "@/modules/workflows/persistence/workflow.repository";

const VALID_STATUSES = new Set<WorkflowExecutionStatus>([
  "pending",
  "running",
  "awaiting_approval",
  "waiting_for_clarification",
  "retrying",
  "completed",
  "failed",
  "cancelled",
]);

export async function GET(request: Request) {
  try {
    const userId = await verifySession();

    if (!userId) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const { searchParams } = new URL(request.url);
    const workflowId = searchParams.get("workflowId")?.trim() || undefined;
    const conversationId =
      searchParams.get("conversationId")?.trim() || undefined;
    const rawStatus = searchParams.get("status")?.trim() || undefined;

    if (
      rawStatus &&
      !VALID_STATUSES.has(rawStatus as WorkflowExecutionStatus)
    ) {
      return NextResponse.json(
        { success: false, error: `Invalid status filter: ${rawStatus}` },
        { status: 400 },
      );
    }

    const limitParam = searchParams.get("limit");
    const offsetParam = searchParams.get("offset");

    const limit = limitParam ? Number(limitParam) : undefined;
    const offset = offsetParam ? Number(offsetParam) : undefined;

    const history = await listWorkflowExecutions({
      userId,
      workflowId,
      conversationId,
      status: rawStatus as WorkflowExecutionStatus | undefined,
      ...(limit !== undefined && Number.isFinite(limit) ? { limit } : {}),
      ...(offset !== undefined && Number.isFinite(offset) ? { offset } : {}),
    });

    return NextResponse.json({
      success: true,
      executions: history.items,
      pagination: {
        total: history.total,
        limit: history.limit,
        offset: history.offset,
      },
    });
  } catch (error) {
    console.error("Failed to list workflow executions:", error);

    return NextResponse.json(
      { success: false, error: "Failed to list workflow executions" },
      { status: 500 },
    );
  }
}
