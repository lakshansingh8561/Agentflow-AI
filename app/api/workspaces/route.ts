
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/security/auth";
import { withUser } from "@/lib/security/with-user";
import { createWorkspaceSchema } from "@/lib/validators/workspace";

export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();

    if (!user) {
      return NextResponse.json(
        { success: false, message: "Authentication required." },
        { status: 401 }
      );
    }

    const body = await request.json();
    const validation = createWorkspaceSchema.safeParse(body);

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

    const { name, description } = validation.data;

    // Create workspace and owner membership in separate operations.
    // Both operations remain inside the same transaction.
    const workspace = await withUser(user.id, async (tx) => {
      const createdWorkspace = await tx.workspaces.create({
        data: {
          name,
          description: description || null,
          owner_id: user.id,
        },
      });

// const diagnostics = await tx.$queryRaw<
//   {
//     db_role: string;
//     app_user_id: string | null;
//     requested_user_id: string;
//     user_matches: boolean;
//     role_matches: boolean;
//     owner_matches: boolean;
//     full_policy_check: boolean;
//   }[]
// >`
//   SELECT
//     current_user::text AS db_role,
//     public.current_app_user()::text AS app_user_id,
//     ${user.id}::text AS requested_user_id,
//     (
//       ${user.id}::uuid = public.current_app_user()
//     ) AS user_matches,
//     (
//       'owner'::text = 'owner'::text
//     ) AS role_matches,
//     public.is_workspace_owner(${createdWorkspace.id}::uuid) AS owner_matches,
//     (
//       ${user.id}::uuid = public.current_app_user()
//       AND 'owner'::text = 'owner'::text
//       AND public.is_workspace_owner(${createdWorkspace.id}::uuid)
//     ) AS full_policy_check
// `;

// console.log("RLS diagnostics:", diagnostics);

      // await tx.workspace_members.create({
      //   data: {
      //     workspace_id: createdWorkspace.id,
      //     user_id: user.id,
      //     role: "owner",
      //   },
      // });
      await tx.$executeRaw`
  INSERT INTO public.workspace_members (
    workspace_id,
    user_id,
    role
  )
  VALUES (
    ${createdWorkspace.id}::uuid,
    ${user.id}::uuid,
    'owner'
  )
`;

console.log("Raw membership INSERT succeeded.");

      const membership = await tx.workspace_members.findUnique({
        where: {
          workspace_id_user_id: {
            workspace_id: createdWorkspace.id,
            user_id: user.id,
          },
        },
        select: {
          user_id: true,
          role: true,
          joined_at: true,
        },
      });

      return {
        ...createdWorkspace,
        workspace_members: membership ? [membership] : [],
      };
    });

    return NextResponse.json(
      {
        success: true,
        message: "Workspace created successfully.",
        data: workspace,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Workspace creation error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to create workspace. Please try again.",
      },
      { status: 500 }
    );
  }
}

export async function GET() {
  try {
    const user = await getCurrentUser();

    if (!user) {
      return NextResponse.json(
        { success: false, message: "Authentication required." },
        { status: 401 }
      );
    }

    const workspaces = await withUser(user.id, async (tx) => {
      return tx.workspaces.findMany({
        where: {
          workspace_members: {
            some: {
              user_id: user.id,
            },
          },
        },
        orderBy: {
          created_at: "desc",
        },
        include: {
          workspace_members: {
            where: {
              user_id: user.id,
            },
            select: {
              user_id: true,
              role: true,
              joined_at: true,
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

    return NextResponse.json({
      success: true,
      data: workspaces,
    });
  } catch (error) {
    console.error("Workspace listing error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to retrieve workspaces.",
      },
      { status: 500 }
    );
  }
}
