
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/security/auth";
import { withUser } from "@/lib/security/with-user";
import { updateWorkspaceSchema } from "@/lib/validators/workspace";

type RouteContext = {
  params: Promise<{ workspaceId: string }>;
};

export async function GET(
  request: NextRequest,
  { params }: RouteContext
) {
  try {
    // 1. Verify authentication
    const user = await getCurrentUser();

    if (!user) {
      return NextResponse.json(
        { success: false, message: "Authentication required." },
        { status: 401 }
      );
    }

    const { workspaceId } = await params;

    // 2. Retrieve workspace under RLS
    const workspace = await withUser(user.id, async (tx) => {
      return tx.workspaces.findFirst({
        where: {
          id: workspaceId,
          workspace_members: {
            some: {
              user_id: user.id,
            },
          },
        },
        include: {
          workspace_members: {
            select: {
              id: true,
              user_id: true,
              role: true,
              joined_at: true,
              users: {
                select: {
                  email: true,
                  profiles: {
                    select: {
                      full_name: true,
                      avatar_url: true,
                    },
                  },
                },
              },
            },
          },
          _count: {
            select: {
              workspace_members: true,
            },
          },
        },
      });
    });

    if (!workspace) {
      return NextResponse.json(
        {
          success: false,
          message: "Workspace not found or access denied.",
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      data: workspace,
    });
  } catch (error) {
    console.error("Workspace details error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to retrieve workspace details.",
      },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: RouteContext
) {
  try {
    // 1. Verify authentication
    const user = await getCurrentUser();

    if (!user) {
      return NextResponse.json(
        { success: false, message: "Authentication required." },
        { status: 401 }
      );
    }

    const { workspaceId } = await params;

    // 2. Validate request body
    const body = await request.json();
    const validation = updateWorkspaceSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Validation failed.",
          errors: validation.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    if (Object.keys(validation.data).length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "Provide at least one field to update.",
        },
        { status: 400 }
      );
    }

    // 3. Check membership and update under RLS
    const result = await withUser(user.id, async (tx) => {
      const membership = await tx.workspace_members.findUnique({
        where: {
          workspace_id_user_id: {
            workspace_id: workspaceId,
            user_id: user.id,
          },
        },
        select: {
          role: true,
        },
      });

      if (!membership) {
        return { status: "not_found" as const };
      }

      if (!["owner", "admin"].includes(membership.role)) {
        return { status: "forbidden" as const };
      }

      const workspace = await tx.workspaces.update({
        where: {
          id: workspaceId,
        },
        data: validation.data,
      });

      return {
        status: "updated" as const,
        workspace,
      };
    });

    if (result.status === "not_found") {
      return NextResponse.json(
        {
          success: false,
          message: "Workspace not found or access denied.",
        },
        { status: 404 }
      );
    }

    if (result.status === "forbidden") {
      return NextResponse.json(
        {
          success: false,
          message: "You do not have permission to update this workspace.",
        },
        { status: 403 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Workspace updated successfully.",
      data: result.workspace,
    });
  } catch (error) {
    console.error("Workspace update error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to update workspace.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: RouteContext
) {
  try {
    // 1. Verify authentication
    const user = await getCurrentUser();

    if (!user) {
      return NextResponse.json(
        { success: false, message: "Authentication required." },
        { status: 401 }
      );
    }

    const { workspaceId } = await params;

    // 2. Find and delete workspace under RLS
    const workspace = await withUser(user.id, async (tx) => {
      const existingWorkspace = await tx.workspaces.findFirst({
        where: {
          id: workspaceId,
          owner_id: user.id,
        },
        select: {
          id: true,
          name: true,
        },
      });

      if (!existingWorkspace) {
        return null;
      }

      await tx.workspaces.delete({
        where: {
          id: workspaceId,
        },
      });

      return existingWorkspace;
    });

    if (!workspace) {
      return NextResponse.json(
        {
          success: false,
          message: "Workspace not found or you are not the owner.",
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Workspace deleted successfully.",
      data: {
        id: workspace.id,
        name: workspace.name,
      },
    });
  } catch (error) {
    console.error("Workspace deletion error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to delete workspace.",
      },
      { status: 500 }
    );
  }
}
