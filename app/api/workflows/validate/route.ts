import { NextRequest, NextResponse } from "next/server";

import { verifySession } from "@/lib/security/session";
import { validateWorkflowDefinition } from "@/modules/workflows/definitions/workflow-validation";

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
    } | null;

    if (!body || !body.workflow) {
      return NextResponse.json(
        { success: false, error: "workflow payload is required" },
        { status: 400 },
      );
    }

    const validation = validateWorkflowDefinition(body.workflow);

    return NextResponse.json({
      success: true,
      validation,
    });
  } catch (error) {
    console.error("Failed to validate workflow:", error);
    return NextResponse.json(
      { success: false, error: "Failed to validate workflow" },
      { status: 500 },
    );
  }
}
