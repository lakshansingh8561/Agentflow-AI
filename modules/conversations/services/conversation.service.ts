
/**
 * AgentFlow AI Conversation Service
 *
 * Handles conversation lifecycle and message persistence.
 * All database operations run through withUser() so PostgreSQL
 * Row Level Security (RLS) is enforced for the authenticated user.
 */

import { Prisma } from "@/lib/generated/prisma/client";
import { withUser } from "@/lib/security/with-user";

import type {
  ConversationDetail,
  ConversationMessageInput,
  ConversationSummary,
} from "@/modules/conversations/types/conversation.types";

/**
 * Creates a new conversation for the authenticated user.
 */
export async function createConversation(
  userId: string,
  model: string,
  title = "New Conversation"
): Promise<ConversationSummary> {
  return withUser(userId, async (tx) => {
    const conversation = await tx.conversations.create({
      data: {
        user_id: userId,
        model,
        title: title.slice(0, 255),
      },
    });

    return {
      id: conversation.id,
      title: conversation.title,
      model: conversation.model,
      createdAt: conversation.created_at,
      updatedAt: conversation.updated_at,
    };
  });
}

/**
 * Retrieves one conversation and its messages.
 * Ownership is checked explicitly in addition to RLS.
 */
export async function getConversation(
  userId: string,
  conversationId: string
): Promise<ConversationDetail | null> {
  return withUser(userId, async (tx) => {
    const conversation = await tx.conversations.findFirst({
      where: {
        id: conversationId,
        user_id: userId,
      },
      include: {
        conversation_messages: {
          orderBy: {
            created_at: "asc",
          },
        },
      },
    });

    if (!conversation) {
      return null;
    }

    return {
      id: conversation.id,
      title: conversation.title,
      model: conversation.model,
      createdAt: conversation.created_at,
      updatedAt: conversation.updated_at,
      messages: conversation.conversation_messages.map((message) => ({
        id: message.id,
        role: message.role as ConversationDetail["messages"][number]["role"],
        content: message.content,
        structuredOutput: message.structured_output,
        createdAt: message.created_at,
      })),
    };
  });
}

/**
 * Lists the authenticated user's conversations.
 */
export async function listConversations(
  userId: string,
  limit = 20
): Promise<ConversationSummary[]> {
  return withUser(userId, async (tx) => {
    const conversations = await tx.conversations.findMany({
      where: {
        user_id: userId,
      },
      orderBy: {
        updated_at: "desc",
      },
      take: Math.min(Math.max(limit, 1), 100),
    });

    return conversations.map((conversation) => ({
      id: conversation.id,
      title: conversation.title,
      model: conversation.model,
      createdAt: conversation.created_at,
      updatedAt: conversation.updated_at,
    }));
  });
}

/**
 * Adds a user or assistant message to an existing conversation.
 *
 * System messages are intentionally not persisted because the
 * database RLS insert policy only permits user and assistant roles.
 */
export async function appendMessage(
  userId: string,
  conversationId: string,
  message: ConversationMessageInput
): Promise<void> {
  if (message.role === "system") {
    throw new Error("System messages cannot be persisted.");
  }

  await withUser(userId, async (tx) => {
    const conversation = await tx.conversations.findFirst({
      where: {
        id: conversationId,
        user_id: userId,
      },
      select: {
        id: true,
        title: true,
      },
    });

    if (!conversation) {
      throw new Error("Conversation not found.");
    }

    const structuredOutput =
      message.structuredOutput == null
        ? undefined
        : (message.structuredOutput as Prisma.InputJsonValue);

    await tx.conversation_messages.create({
      data: {
        conversation_id: conversationId,
        role: message.role,
        content: message.content,
        ...(structuredOutput !== undefined && {
          structured_output: structuredOutput,
        }),
      },
    });

    // Use the first user message as the conversation title.
    const newTitle =
      message.role === "user" &&
      conversation.title === "New Conversation"
        ? message.content.trim().slice(0, 80) || "New Conversation"
        : conversation.title;

    await tx.conversations.update({
      where: {
        id: conversationId,
      },
      data: {
        updated_at: new Date(),
        ...(newTitle !== conversation.title && {
          title: newTitle,
        }),
      },
    });
  });
}

/**
 * Retrieves recent conversation messages for AI context.
 * Results are returned oldest-to-newest for prompt construction.
 */
export async function getRecentConversationMessages(
  userId: string,
  conversationId: string,
  limit = 20
): Promise<ConversationDetail["messages"]> {
  return withUser(userId, async (tx) => {
    const conversation = await tx.conversations.findFirst({
      where: {
        id: conversationId,
        user_id: userId,
      },
      select: {
        id: true,
      },
    });

    if (!conversation) {
      throw new Error("Conversation not found.");
    }

    const messages = await tx.conversation_messages.findMany({
      where: {
        conversation_id: conversationId,
      },
      orderBy: {
        created_at: "desc",
      },
      take: Math.min(Math.max(limit, 1), 100),
    });

    return messages.reverse().map((message) => ({
      id: message.id,
      role: message.role as ConversationDetail["messages"][number]["role"],
      content: message.content,
      structuredOutput: message.structured_output,
      createdAt: message.created_at,
    }));
  });
}

/**
 * Deletes a conversation owned by the authenticated user.
 * Its messages are deleted automatically through the database
 * cascade relationship.
 */
export async function deleteConversation(
  userId: string,
  conversationId: string
): Promise<boolean> {
  return withUser(userId, async (tx) => {
    const result = await tx.conversations.deleteMany({
      where: {
        id: conversationId,
        user_id: userId,
      },
    });

    return result.count > 0;
  });
}


/**
 * Renames a conversation owned by the authenticated user.
 */
export async function renameConversation(
  userId: string,
  conversationId: string,
  title: string
): Promise<boolean> {
  const trimmedTitle = title.trim();

  if (!trimmedTitle || trimmedTitle.length > 255) {
    throw new Error("Conversation title must be between 1 and 255 characters.");
  }

  return withUser(userId, async (tx) => {
    const result = await tx.conversations.updateMany({
      where: {
        id: conversationId,
        user_id: userId,
      },
      data: {
        title: trimmedTitle,
        updated_at: new Date(),
      },
    });

    return result.count > 0;
  });
}

