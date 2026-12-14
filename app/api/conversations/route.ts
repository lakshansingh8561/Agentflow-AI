
/**
 * AgentFlow AI Conversations API
 *
 * Responsibilities:
 * 1. Authenticate conversation requests.
 * 2. Create conversations for the current user.
 * 3. List conversations belonging to the current user.
 * 4. Validate incoming request data.
 */

import { NextRequest, NextResponse } from "next/server";

import {
  createConversation,
  listConversations,
} from "@/modules/conversations/services/conversation.service";

import { verifySession } from "@/lib/security/session";

/**
 * Returns a standardized API error response.
 */
function errorResponse(
  message: string,
  status: number,
  code: string
) {
  return NextResponse.json(
    {
      success: false,
      error: message,
      code,
    },
    { status }
  );
}

/**
 * Creates a new conversation for the authenticated user.
 */
export async function POST(request: NextRequest) {
  try {
    // Verify the user's existing application session.
    const userId = await verifySession();

    if (!userId) {
      return errorResponse(
        "Authentication is required.",
        401,
        "UNAUTHORIZED"
      );
    }

    // Parse and validate the incoming JSON body.
    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return errorResponse(
        "The request body must contain valid JSON.",
        400,
        "INVALID_REQUEST"
      );
    }

    if (
      typeof body !== "object" ||
      body === null ||
      Array.isArray(body)
    ) {
      return errorResponse(
        "The request body must be a JSON object.",
        400,
        "INVALID_REQUEST"
      );
    }

    const { model, title } = body as Record<string, unknown>;

    // The conversation model is required by the database schema.
    const selectedModel =
      typeof model === "string" && model.trim()
        ? model.trim()
        : process.env.GEMINI_MODEL;

    if (
      !selectedModel ||
      selectedModel.length > 100
    ) {
      return errorResponse(
        "A valid AI model configuration is required.",
        500,
        "INVALID_MODEL"
      );
    }

    // Validate the optional conversation title.
    if (
      title !== undefined &&
      (typeof title !== "string" || title.trim().length > 255)
    ) {
      return errorResponse(
        "The conversation title must be a string of at most 255 characters.",
        400,
        "INVALID_TITLE"
      );
    }

    // Create the conversation using the authenticated user's ID.
    const conversation = await createConversation(
      userId,
      selectedModel,
      typeof title === "string" && title.trim()
        ? title.trim()
        : "New Conversation"
    );

    return NextResponse.json(
      {
        success: true,
        data: conversation,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Create conversation API error:", error);

    return errorResponse(
      "Unable to create the conversation.",
      500,
      "CONVERSATION_CREATE_FAILED"
    );
  }
}

/**
 * Lists conversations belonging to the authenticated user.
 */
export async function GET(request: NextRequest) {
  try {
    // Verify the user's existing application session.
    const userId = await verifySession();

    if (!userId) {
      return errorResponse(
        "Authentication is required.",
        401,
        "UNAUTHORIZED"
      );
    }

    // Read the optional conversation limit from the query string.
    const limitParam = request.nextUrl.searchParams.get("limit");

    let limit = 20;

    if (limitParam !== null) {
      if (!/^\d+$/.test(limitParam)) {
        return errorResponse(
          "The conversation limit must be a positive integer.",
          400,
          "INVALID_LIMIT"
        );
      }

      limit = Number(limitParam);

      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
        return errorResponse(
          "The conversation limit must be between 1 and 100.",
          400,
          "INVALID_LIMIT"
        );
      }
    }

    // Retrieve only the authenticated user's conversations.
    const conversations = await listConversations(userId, limit);

    return NextResponse.json({
      success: true,
      data: conversations,
    });
  } catch (error) {
    console.error("List conversations API error:", error);

    return errorResponse(
      "Unable to retrieve conversations.",
      500,
      "CONVERSATION_LIST_FAILED"
    );
  }
}
