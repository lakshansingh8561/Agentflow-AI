
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/database/prisma";
import { hashPassword } from "@/lib/security/password";
import { registerSchema } from "@/lib/validators/auth";

export async function POST(request: NextRequest) {
  try {
    // 1. Read request body
    const body = await request.json();

    // 2. Validate registration data
    const validation = registerSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Validation failed",
          errors: validation.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { full_name, email, password } = validation.data;

    // 3. Check for an existing account
    const existingUser = await prisma.users.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existingUser) {
      return NextResponse.json(
        {
          success: false,
          message: "An account with this email already exists.",
        },
        { status: 409 }
      );
    }

    // 4. Hash the password
    const passwordHash = await hashPassword(password);

    // 5. Create user and profile in one transaction
    const user = await prisma.users.create({
      data: {
        email,
        password_hash: passwordHash,
        profiles: {
          create: {
            full_name,
          },
        },
      },
      select: {
        id: true,
        email: true,
        is_verified: true,
        created_at: true,
        profiles: {
          select: {
            full_name: true,
            username: true,
            avatar_url: true,
          },
        },
      },
    });

    // 6. Return safe user information
    return NextResponse.json(
      {
        success: true,
        message: "Account created successfully!",
        data: user,
      },
      { status: 201 }
    );

  } catch (error: unknown) {
    // Handle unique constraint conflicts safely
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "An account with this email already exists.",
        },
        { status: 409 }
      );
    }

    console.error("Registration error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to create your account. Please try again.",
      },
      { status: 500 }
    );
  }
}
