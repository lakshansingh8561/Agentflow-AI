import { NextResponse } from "next/server";

import { verifySession } from "@/lib/security/session";
import { listPendingApprovals } from "@/modules/agents/services/tool-approval.service";

export async function GET() {
  try {
    const userId = await verifySession();
    if (!userId) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const approvals = await listPendingApprovals(userId);
    return NextResponse.json({ success: true, approvals });
  } catch (error) {
    console.error("Failed to list pending approvals:", error);
    return NextResponse.json(
      { success: false, error: "Failed to list pending approvals" },
      { status: 500 },
    );
  }
}
