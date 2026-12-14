import { NextRequest, NextResponse } from "next/server";

import { verifySession } from "@/lib/security/session";
import { dryRunWorkflow } from "@/modules/workflows/engine/workflow-dry-run.service";
import { getWorkflowDefinition } from "@/modules/workflows/persistence/workflow.repository";

interface RouteContext {
  params: Promise<{ workflowId: string }>;
}

export async function POST(
  request: NextRequest,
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

    const { workflowId } = await params;
    const body = (await request.json().catch(() => ({}))) as {
      workflow?: unknown;
      triggerInput?: unknown;
      variables?: unknown;
    };

    const workflow =
      body.workflow ?? (await getWorkflowDefinition(workflowId, userId));

    if (!workflow) {
      return NextResponse.json(
        { success: false, error: "Workflow not found" },
        { status: 404 },
      );
    }

    const triggerInput =
      body.triggerInput &&
      typeof body.triggerInput === "object" &&
      !Array.isArray(body.triggerInput)
        ? (body.triggerInput as Record<string, unknown>)
        : {};

    const variables =
      body.variables &&
      typeof body.variables === "object" &&
      !Array.isArray(body.variables)
        ? (body.variables as Record<string, unknown>)
        : undefined;

    const result = await dryRunWorkflow({
      workflow,
      userId,
      triggerInput,
      variables,
    });

    return NextResponse.json(
      {
        success: result.valid && !result.error,
        ...result,
      },
      { status: result.valid ? 200 : 400 },
    );
  } catch (error) {
    console.error("Failed to test workflow:", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error ? error.message : "Failed to test workflow",
      },
      { status: 500 },
    );
  }
}
