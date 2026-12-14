import { NextRequest, NextResponse } from "next/server";

import { verifySession } from "@/lib/security/session";
import { validateWorkflowDefinition } from "@/modules/workflows/definitions/workflow-validation";
import type { WorkflowDefinition } from "@/modules/workflows/definitions/workflow.types";
import {
  listWorkflowDefinitions,
  saveWorkflowDefinition,
} from "@/modules/workflows/persistence/workflow.repository";

const VALID_STATUSES = new Set(["draft", "published", "archived"]);

export async function GET(request: NextRequest) {
  try {
    const userId = await verifySession();
    if (!userId) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const { searchParams } = request.nextUrl;
    const statusParam = searchParams.get("status");
    const workspaceId = searchParams.get("workspaceId") ?? undefined;
    const search = searchParams.get("search") ?? undefined;

    const status =
      statusParam && VALID_STATUSES.has(statusParam)
        ? (statusParam as WorkflowDefinition["status"])
        : undefined;

    const workflows = await listWorkflowDefinitions({
      userId,
      workspaceId,
      status,
      search,
    });

    return NextResponse.json({
      success: true,
      workflows,
    });
  } catch (error) {
    console.error("Failed to list workflows:", error);
    return NextResponse.json(
      { success: false, error: "Failed to list workflows" },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const userId = await verifySession();
    if (!userId) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const body = (await request.json().catch(() => null)) as {
      workflow?: unknown;
      workspaceId?: unknown;
    } | null;

    if (!body || !body.workflow) {
      return NextResponse.json(
        { success: false, error: "workflow payload is required" },
        { status: 400 },
      );
    }

    const validation = validateWorkflowDefinition(body.workflow);
    if (!validation.valid) {
      return NextResponse.json(
        {
          success: false,
          error: validation.errors[0]?.message ?? "Invalid workflow definition",
          validation,
        },
        { status: 400 },
      );
    }

    const workspaceId =
      typeof body.workspaceId === "string" && body.workspaceId.trim().length > 0
        ? body.workspaceId
        : null;

    const saved = await saveWorkflowDefinition({
      userId,
      workflow: body.workflow as WorkflowDefinition,
      workspaceId,
    });

    return NextResponse.json(
      {
        success: true,
        workflow: saved,
        validation,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Failed to create workflow:", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error ? error.message : "Failed to create workflow",
      },
      { status: 500 },
    );
  }
}
