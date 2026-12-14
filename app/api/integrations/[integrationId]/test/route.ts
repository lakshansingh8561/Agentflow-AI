import { NextResponse } from "next/server";

import { verifySession } from "@/lib/security/session";
import { runIntegrationConnectionTest } from "@/modules/integrations/core/connector-registry";

interface RouteContext {
  params: Promise<{ integrationId: string }>;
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

    const { integrationId } = await params;
    const result = await runIntegrationConnectionTest(integrationId, userId);

    return NextResponse.json(
      { success: result.ok, result },
      { status: result.ok ? 200 : 400 },
    );
  } catch (error) {
    console.error("Integration test failed:", error);
    return NextResponse.json(
      { success: false, error: "Integration connection test failed" },
      { status: 500 },
    );
  }
}
