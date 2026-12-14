
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/database/prisma";
import { verifyPassword } from "@/lib/security/password";
import { createSession } from "@/lib/security/session";
import { loginSchema } from "@/lib/validators/auth";

export async function POST(request: NextRequest) {
  try {
    // 1. Read request body
    const body = await request.json();

    // 2. Validate input
    const validation = loginSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid login details.",
          errors: validation.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { email, password } = validation.data;

    // 3. Find user
    const user = await prisma.users.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        password_hash: true,
        is_active: true,
        is_verified: true,
        profiles: {
          select: {
            full_name: true,
            avatar_url: true,
          },
        },
      },
    });

    // 4. Verify credentials
    if (!user || !user.is_active) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid email or password.",
        },
        { status: 401 }
      );
    }

    const passwordIsValid = await verifyPassword(
      password,
      user.password_hash
    );

    if (!passwordIsValid) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid email or password.",
        },
        { status: 401 }
      );
    }

    // 5. Create authenticated session
    await createSession(user.id);

    // 6. Return safe user information
    return NextResponse.json({
      success: true,
      message: "Login successful!",
      data: {
        id: user.id,
        email: user.email,
        full_name: user.profiles?.full_name ?? null,
        avatar_url: user.profiles?.avatar_url ?? null,
        is_verified: user.is_verified,
      },
    });

  } catch (error) {
    console.error("Login error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to process login. Please try again.",
      },
      { status: 500 }
    );
  }
}
