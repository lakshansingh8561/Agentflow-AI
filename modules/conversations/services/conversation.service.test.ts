
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockWithUser, mockTx } = vi.hoisted(() => ({
  mockWithUser: vi.fn(),
  mockTx: {
    conversations: {
      create: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    conversation_messages: {
      create: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

vi.mock("@/lib/security/with-user", () => ({
  withUser: mockWithUser,
}));

import {
  createConversation,
  getConversation,
  listConversations,
  appendMessage,
  getRecentConversationMessages,
  deleteConversation,
  renameConversation,
} from "./conversation.service";

const userId = "user-123";
const conversationId = "conversation-123";

const createdAt = new Date("2026-11-30T08:00:00Z");
const updatedAt = new Date("2026-11-30T09:00:00Z");

const sampleConversation = {
  id: conversationId,
  user_id: userId,
  title: "Test Conversation",
  model: "gemini-3.5-flash-lite",
  created_at: createdAt,
  updated_at: updatedAt,
};

describe("Conversation Service", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockWithUser.mockImplementation(
      async (_userId: string, callback: (tx: typeof mockTx) => Promise<unknown>) =>
        callback(mockTx),
    );
  });

  describe("createConversation", () => {
    it("creates a conversation with the supplied details", async () => {
      mockTx.conversations.create.mockResolvedValue(sampleConversation);

      const result = await createConversation(
        userId,
        "gemini-3.5-flash-lite",
        "Test Conversation",
      );

      expect(result).toEqual({
        id: conversationId,
        title: "Test Conversation",
        model: "gemini-3.5-flash-lite",
        createdAt,
        updatedAt,
      });

      expect(mockWithUser).toHaveBeenCalledWith(
        userId,
        expect.any(Function),
      );

      expect(mockTx.conversations.create).toHaveBeenCalledWith({
        data: {
          user_id: userId,
          model: "gemini-3.5-flash-lite",
          title: "Test Conversation",
        },
      });
    });

    it("uses the default conversation title", async () => {
      mockTx.conversations.create.mockResolvedValue({
        ...sampleConversation,
        title: "New Conversation",
      });

      await createConversation(userId, "gemini-3.5-flash-lite");

      expect(mockTx.conversations.create).toHaveBeenCalledWith({
        data: {
          user_id: userId,
          model: "gemini-3.5-flash-lite",
          title: "New Conversation",
        },
      });
    });

    it("limits conversation titles to 255 characters", async () => {
      mockTx.conversations.create.mockResolvedValue(sampleConversation);

      await createConversation(
        userId,
        "gemini-3.5-flash-lite",
        "A".repeat(300),
      );

      expect(mockTx.conversations.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          title: "A".repeat(255),
        }),
      });
    });
  });

  describe("getConversation", () => {
    it("returns a conversation with its messages", async () => {
      mockTx.conversations.findFirst.mockResolvedValue({
        ...sampleConversation,
        conversation_messages: [
          {
            id: "message-1",
            role: "user",
            content: "Hello",
            structured_output: null,
            created_at: createdAt,
          },
        ],
      });

      const result = await getConversation(userId, conversationId);

      expect(result).toEqual({
        id: conversationId,
        title: "Test Conversation",
        model: "gemini-3.5-flash-lite",
        createdAt,
        updatedAt,
        messages: [
          {
            id: "message-1",
            role: "user",
            content: "Hello",
            structuredOutput: null,
            createdAt,
          },
        ],
      });

      expect(mockTx.conversations.findFirst).toHaveBeenCalledWith({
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
    });

    it("returns null when the conversation does not exist or is not owned by the user", async () => {
      mockTx.conversations.findFirst.mockResolvedValue(null);

      const result = await getConversation(userId, conversationId);

      expect(result).toBeNull();
    });
  });

  describe("listConversations", () => {
    it("returns the user's conversations", async () => {
      mockTx.conversations.findMany.mockResolvedValue([
        sampleConversation,
      ]);

      const result = await listConversations(userId);

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe(conversationId);

      expect(mockTx.conversations.findMany).toHaveBeenCalledWith({
        where: {
          user_id: userId,
        },
        orderBy: {
          updated_at: "desc",
        },
        take: 20,
      });
    });

    it("limits the requested result count to 100", async () => {
      mockTx.conversations.findMany.mockResolvedValue([]);

      await listConversations(userId, 200);

      expect(mockTx.conversations.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          take: 100,
        }),
      );
    });

    it("enforces a minimum result count of 1", async () => {
      mockTx.conversations.findMany.mockResolvedValue([]);

      await listConversations(userId, 0);

      expect(mockTx.conversations.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          take: 1,
        }),
      );
    });
  });

  describe("appendMessage", () => {
    it("rejects system messages without accessing the database", async () => {
      await expect(
        appendMessage(userId, conversationId, {
          role: "system",
          content: "System instructions",
        }),
      ).rejects.toThrow("System messages cannot be persisted.");

      expect(mockWithUser).not.toHaveBeenCalled();
    });

    it("rejects messages for a conversation not owned by the user", async () => {
      mockTx.conversations.findFirst.mockResolvedValue(null);

      await expect(
        appendMessage(userId, conversationId, {
          role: "user",
          content: "Hello",
        }),
      ).rejects.toThrow("Conversation not found.");

      expect(mockTx.conversation_messages.create).not.toHaveBeenCalled();
    });

    it("persists a user message and updates the conversation title", async () => {
      mockTx.conversations.findFirst.mockResolvedValue({
        id: conversationId,
        title: "New Conversation",
      });

      mockTx.conversation_messages.create.mockResolvedValue({});
      mockTx.conversations.update.mockResolvedValue({});

      await appendMessage(userId, conversationId, {
        role: "user",
        content: "  Tell me about my business  ",
      });

      expect(mockTx.conversation_messages.create).toHaveBeenCalledWith({
        data: {
          conversation_id: conversationId,
          role: "user",
          content: "  Tell me about my business  ",
        },
      });

      expect(mockTx.conversations.update).toHaveBeenCalledWith({
        where: {
          id: conversationId,
        },
        data: expect.objectContaining({
          title: "Tell me about my business",
          updated_at: expect.any(Date),
        }),
      });
    });

    it("persists structured output when provided", async () => {
      mockTx.conversations.findFirst.mockResolvedValue({
        id: conversationId,
        title: "Existing Conversation",
      });

      mockTx.conversation_messages.create.mockResolvedValue({});
      mockTx.conversations.update.mockResolvedValue({});

      const structuredOutput = {
        businessName: "Genpire",
        industry: "E-commerce",
      };

      await appendMessage(userId, conversationId, {
        role: "assistant",
        content: "Business summary",
        structuredOutput,
      });

      expect(mockTx.conversation_messages.create).toHaveBeenCalledWith({
        data: {
          conversation_id: conversationId,
          role: "assistant",
          content: "Business summary",
          structured_output: structuredOutput,
        },
      });
    });
  });

  describe("getRecentConversationMessages", () => {
    it("returns recent messages in chronological order", async () => {
      mockTx.conversations.findFirst.mockResolvedValue({
        id: conversationId,
      });

      mockTx.conversation_messages.findMany.mockResolvedValue([
        {
          id: "message-2",
          role: "assistant",
          content: "Second message",
          structured_output: null,
          created_at: updatedAt,
        },
        {
          id: "message-1",
          role: "user",
          content: "First message",
          structured_output: null,
          created_at: createdAt,
        },
      ]);

      const result = await getRecentConversationMessages(
        userId,
        conversationId,
      );

      expect(result.map((message) => message.content)).toEqual([
        "First message",
        "Second message",
      ]);

      expect(mockTx.conversation_messages.findMany).toHaveBeenCalledWith({
        where: {
          conversation_id: conversationId,
        },
        orderBy: {
          created_at: "desc",
        },
        take: 20,
      });
    });

    it("rejects requests for conversations not owned by the user", async () => {
      mockTx.conversations.findFirst.mockResolvedValue(null);

      await expect(
        getRecentConversationMessages(userId, conversationId),
      ).rejects.toThrow("Conversation not found.");

      expect(mockTx.conversation_messages.findMany).not.toHaveBeenCalled();
    });
  });

  describe("deleteConversation", () => {
    it("returns true when a conversation is deleted", async () => {
      mockTx.conversations.deleteMany.mockResolvedValue({
        count: 1,
      });

      const result = await deleteConversation(userId, conversationId);

      expect(result).toBe(true);

      expect(mockTx.conversations.deleteMany).toHaveBeenCalledWith({
        where: {
          id: conversationId,
          user_id: userId,
        },
      });
    });

    it("returns false when no owned conversation is deleted", async () => {
      mockTx.conversations.deleteMany.mockResolvedValue({
        count: 0,
      });

      const result = await deleteConversation(userId, conversationId);

      expect(result).toBe(false);
    });
  });

  describe("renameConversation", () => {
    it("renames a conversation using a trimmed title", async () => {
      mockTx.conversations.updateMany.mockResolvedValue({
        count: 1,
      });

      const result = await renameConversation(
        userId,
        conversationId,
        "  Updated Title  ",
      );

      expect(result).toBe(true);

      expect(mockTx.conversations.updateMany).toHaveBeenCalledWith({
        where: {
          id: conversationId,
          user_id: userId,
        },
        data: {
          title: "Updated Title",
          updated_at: expect.any(Date),
        },
      });
    });

    it("rejects an empty title", async () => {
      await expect(
        renameConversation(userId, conversationId, "   "),
      ).rejects.toThrow(
        "Conversation title must be between 1 and 255 characters.",
      );

      expect(mockWithUser).not.toHaveBeenCalled();
    });

    it("rejects titles longer than 255 characters", async () => {
      await expect(
        renameConversation(userId, conversationId, "A".repeat(256)),
      ).rejects.toThrow(
        "Conversation title must be between 1 and 255 characters.",
      );

      expect(mockWithUser).not.toHaveBeenCalled();
    });

    it("returns false when the conversation is not owned by the user", async () => {
      mockTx.conversations.updateMany.mockResolvedValue({
        count: 0,
      });

      const result = await renameConversation(
        userId,
        conversationId,
        "Updated Title",
      );

      expect(result).toBe(false);
    });
  });
});
