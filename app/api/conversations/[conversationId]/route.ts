
import { NextRequest, NextResponse } from "next/server";

import { verifySession } from "@/lib/security/session";
import {
  getConversation,
  deleteConversation,
  renameConversation,
} from "@/modules/conversations/services/conversation.service";

interface RouteContext {
  params: Promise<{
    conversationId: string;
  }>;
}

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
 * Retrieves a conversation and its messages.
 */
export async function GET(
  _request: NextRequest,
  { params }: RouteContext
) {
  try {
    const userId = await verifySession();

    if (!userId) {
      return errorResponse(
        "Authentication is required.",
        401,
        "UNAUTHORIZED"
      );
    }

    const { conversationId } = await params;

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        conversationId
      )
    ) {
      return errorResponse(
        "A valid conversation ID is required.",
        400,
        "INVALID_CONVERSATION_ID"
      );
    }

    const conversation = await getConversation(
      userId,
      conversationId
    );

    if (!conversation) {
      return errorResponse(
        "Conversation not found.",
        404,
        "CONVERSATION_NOT_FOUND"
      );
    }

    return NextResponse.json({
      success: true,
      data: conversation,
    });
  } catch (error) {
    console.error("Get conversation API error:", error);

    return errorResponse(
      "Unable to retrieve the conversation.",
      500,
      "CONVERSATION_FETCH_FAILED"
    );
  }
}


/**
 * Renames a conversation owned by the authenticated user.
 */
export async function PATCH(
  request: NextRequest,
  { params }: RouteContext
) {
  try {
    const userId = await verifySession();

    if (!userId) {
      return errorResponse(
        "Authentication is required.",
        401,
        "UNAUTHORIZED"
      );
    }

    const { conversationId } = await params;

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        conversationId
      )
    ) {
      return errorResponse(
        "A valid conversation ID is required.",
        400,
        "INVALID_CONVERSATION_ID"
      );
    }

    const body = await request.json();

    if (
      typeof body.title !== "string" ||
      !body.title.trim() ||
      body.title.trim().length > 255
    ) {
      return errorResponse(
        "Title must be between 1 and 255 characters.",
        400,
        "INVALID_CONVERSATION_TITLE"
      );
    }

    const renamed = await renameConversation(
      userId,
      conversationId,
      body.title
    );

    if (!renamed) {
      return errorResponse(
        "Conversation not found.",
        404,
        "CONVERSATION_NOT_FOUND"
      );
    }

    return NextResponse.json({
      success: true,
      message: "Conversation renamed successfully.",
    });
  } catch (error) {
    console.error("Rename conversation API error:", error);

    return errorResponse(
      "Unable to rename the conversation.",
      500,
      "CONVERSATION_RENAME_FAILED"
    );
  }
}


/**
 * Deletes a conversation owned by the authenticated user.
 */
export async function DELETE(
  _request: NextRequest,
  { params }: RouteContext
) {
  try {
    const userId = await verifySession();

    if (!userId) {
      return errorResponse(
        "Authentication is required.",
        401,
        "UNAUTHORIZED"
      );
    }

    const { conversationId } = await params;

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        conversationId
      )
    ) {
      return errorResponse(
        "A valid conversation ID is required.",
        400,
        "INVALID_CONVERSATION_ID"
      );
    }

    const deleted = await deleteConversation(
      userId,
      conversationId
    );

    if (!deleted) {
      return errorResponse(
        "Conversation not found.",
        404,
        "CONVERSATION_NOT_FOUND"
      );
    }

    return NextResponse.json({
      success: true,
      message: "Conversation deleted successfully.",
    });
  } catch (error) {
    console.error("Delete conversation API error:", error);

    return errorResponse(
      "Unable to delete the conversation.",
      500,
      "CONVERSATION_DELETE_FAILED"
    );
  }
}
