import { NextRequest, NextResponse } from "next/server";

import { verifySession } from "@/lib/security/session";
import { validateWorkflowDefinition } from "@/modules/workflows/definitions/workflow-validation";
import type { WorkflowDefinition } from "@/modules/workflows/definitions/workflow.types";
import {
  deleteWorkflowDefinition,
  getWorkflowDefinition,
  saveWorkflowDefinition,
} from "@/modules/workflows/persistence/workflow.repository";

interface RouteContext {
  params: Promise<{ workflowId: string }>;
}

export async function GET(
  _request: NextRequest,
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
    const workflow = await getWorkflowDefinition(workflowId, userId);

    if (!workflow) {
      return NextResponse.json(
        { success: false, error: "Workflow not found" },
        { status: 404 },
      );
    }

    return NextResponse.json({
      success: true,
      workflow,
    });
  } catch (error) {
    console.error("Failed to load workflow:", error);
    return NextResponse.json(
      { success: false, error: "Failed to load workflow" },
      { status: 500 },
    );
  }
}

export async function PUT(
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
    const body = (await request.json().catch(() => null)) as {
      workflow?: unknown;
      workspaceId?: unknown;
    } | null;

    if (!body || !body.workflow || typeof body.workflow !== "object") {
      return NextResponse.json(
        { success: false, error: "workflow payload is required" },
        { status: 400 },
      );
    }

    const candidate = {
      ...(body.workflow as Record<string, unknown>),
      id: workflowId,
    };

    const validation = validateWorkflowDefinition(candidate);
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
        : undefined;

    const saved = await saveWorkflowDefinition({
      userId,
      workflow: candidate as WorkflowDefinition,
      ...(workspaceId !== undefined ? { workspaceId } : {}),
    });

    return NextResponse.json({
      success: true,
      workflow: saved,
      validation,
    });
  } catch (error) {
    console.error("Failed to save workflow:", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error ? error.message : "Failed to save workflow",
      },
      { status: 500 },
    );
  }
}

export async function DELETE(
  _request: NextRequest,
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
    const deleted = await deleteWorkflowDefinition(workflowId, userId);

    if (!deleted) {
      return NextResponse.json(
        { success: false, error: "Workflow not found" },
        { status: 404 },
      );
    }

    return NextResponse.json({
      success: true,
      deletedId: workflowId,
    });
  } catch (error) {
    console.error("Failed to delete workflow:", error);
    return NextResponse.json(
      { success: false, error: "Failed to delete workflow" },
      { status: 500 },
    );
  }
}
