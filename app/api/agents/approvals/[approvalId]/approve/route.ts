import { NextResponse } from "next/server";
import { verifySession } from "@/lib/security/session";
import {
  approveToolCall,
  getToolApproval,
} from "@/modules/agents/services/tool-approval.service";
import { resumeAgentExecution } from "@/modules/agents/services/agent-graph.service";

interface RouteContext {
  params: Promise<{ approvalId: string }>;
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

    const { approvalId } = await params;
    const approval = await getToolApproval(approvalId, userId);

    if (!approval) {
      return NextResponse.json(
        { success: false, error: "Approval not found" },
        { status: 404 },
      );
    }

    if (
        !["pending", "approved"].includes(approval.status) ||
        !approval.thread_id ||
        approval.expires_at <= new Date()
    ) {
            return NextResponse.json(
                { success: false, error: "Approval is no longer valid" },
                { status: 409 },
            );
        }

        if (approval.status === "pending") {
            const updated = await approveToolCall(approvalId, {
                userId,
                conversationId: approval.conversation_id,
            });

        if (!updated) {
            const latestApproval = await getToolApproval(approvalId, userId);

            if (latestApproval?.status !== "approved") {
            return NextResponse.json(
                { success: false, error: "Approval could not be updated" },
                { status: 409 },
            );
            }
        }
    }

    const result = await resumeAgentExecution(
        approval.thread_id,
        approvalId,
        true,
    );

    return NextResponse.json({
      success: true,
      result,
    });
  } catch (error) {
    console.error("Agent approval failed:", error);

    return NextResponse.json(
      { success: false, error: "Failed to approve tool execution" },
      { status: 500 },
    );
  }
}