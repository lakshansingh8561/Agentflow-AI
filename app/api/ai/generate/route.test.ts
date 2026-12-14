
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const {
  mockGenerateAIResponse,
  mockVerifySession,
  mockStreamAIResponse,
  mockCreateConversation,
  mockAppendMessage,
  mockGetRecentConversationMessages,
} = vi.hoisted(() => ({
  mockGenerateAIResponse: vi.fn(),
  mockVerifySession: vi.fn(),
  mockStreamAIResponse: vi.fn(),
  mockCreateConversation: vi.fn(),
  mockAppendMessage: vi.fn(),
  mockGetRecentConversationMessages: vi.fn(),
}));

vi.mock("@/modules/ai/services/ai.service", () => ({
  generateAIResponse: mockGenerateAIResponse,
  streamAIResponse: mockStreamAIResponse,
}));

vi.mock("@/lib/security/session", () => ({
  verifySession: mockVerifySession,
}));

vi.mock("@/modules/conversations/services/conversation.service", () => ({
  createConversation: mockCreateConversation,
  appendMessage: mockAppendMessage,
  getRecentConversationMessages: mockGetRecentConversationMessages,
}));

import { POST } from "./route";

describe("POST /api/ai/generate", () => {
  const conversationId = "550e8400-e29b-41d4-a716-446655440000";

  function createRequest(body: unknown) {
    return new NextRequest("http://localhost:3000/api/ai/generate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();

    mockVerifySession.mockResolvedValue(null);
    mockStreamAIResponse.mockImplementation(async function* () {
      yield "This is a ";
      yield "streamed test response.";
    });
    mockCreateConversation.mockResolvedValue({
      id: conversationId,
    });
    mockGetRecentConversationMessages.mockResolvedValue([]);
    mockAppendMessage.mockResolvedValue(undefined);

    mockGenerateAIResponse.mockResolvedValue({
      content: "This is a test AI response.",
      model: "gemini-3.5-flash-lite",
      provider: "gemini",
    });
  });

  it("rejects malformed JSON", async () => {
    const request = new NextRequest(
      "http://localhost:3000/api/ai/generate",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: "{invalid-json",
      },
    );

    const response = await POST(request);

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      success: false,
      code: "INVALID_REQUEST",
    });

    expect(mockGenerateAIResponse).not.toHaveBeenCalled();
  });

  it("rejects a non-object request body", async () => {
    const response = await POST(createRequest(["invalid"]));

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      success: false,
      code: "INVALID_REQUEST",
    });
  });

  it("rejects a missing prompt", async () => {
    const response = await POST(createRequest({}));

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      success: false,
      error: "A valid prompt or prompt template name is required.",
    });
  });

  it("rejects invalid temperature", async () => {
    const response = await POST(
      createRequest({
        prompt: "Hello",
        temperature: 3,
      }),
    );

    expect(response.status).toBe(400);
    expect(mockGenerateAIResponse).not.toHaveBeenCalled();
  });

  it("rejects invalid maximum output tokens", async () => {
    const response = await POST(
      createRequest({
        prompt: "Hello",
        maxOutputTokens: 0,
      }),
    );

    expect(response.status).toBe(400);
    expect(mockGenerateAIResponse).not.toHaveBeenCalled();
  });

  it("rejects an unsupported response format", async () => {
    const response = await POST(
      createRequest({
        prompt: "Hello",
        responseFormat: "xml",
      }),
    );

    expect(response.status).toBe(400);
    expect(mockGenerateAIResponse).not.toHaveBeenCalled();
  });

  it("rejects a response schema without JSON mode", async () => {
    const response = await POST(
      createRequest({
        prompt: "Hello",
        responseSchema: {
          type: "object",
        },
      }),
    );

    expect(response.status).toBe(400);
    expect(mockGenerateAIResponse).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated requests with an existing conversation ID", async () => {
    const response = await POST(
      createRequest({
        prompt: "Hello",
        conversationId,
      }),
    );

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({
      success: false,
      code: "UNAUTHORIZED",
    });

    expect(mockGenerateAIResponse).not.toHaveBeenCalled();
  });

  it("generates a response for a valid unauthenticated request", async () => {
    const response = await POST(
      createRequest({
        prompt: "Hello AgentFlow",
      }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      success: true,
      data: {
        content: "This is a test AI response.",
        model: "gemini-3.5-flash-lite",
        provider: "gemini",
        conversationId: null,
      },
    });

    expect(mockGenerateAIResponse).toHaveBeenCalledTimes(1);
  });

  it("creates and persists a conversation for an authenticated user", async () => {
    mockVerifySession.mockResolvedValue("user-123");
    vi.stubEnv("GEMINI_MODEL", "gemini-3.5-flash-lite");

    const response = await POST(
      createRequest({
        prompt: "Tell me about AgentFlow",
      }),
    );

    expect(response.status).toBe(200);

    expect(mockCreateConversation).toHaveBeenCalledWith(
      "user-123",
      "gemini-3.5-flash-lite",
      "Tell me about AgentFlow",
    );

    expect(mockAppendMessage).toHaveBeenCalledTimes(2);

    expect(mockAppendMessage).toHaveBeenNthCalledWith(
      1,
      "user-123",
      conversationId,
      {
        role: "user",
        content: "Tell me about AgentFlow",
      },
    );

    expect(mockAppendMessage).toHaveBeenNthCalledWith(
      2,
      "user-123",
      conversationId,
      {
        role: "assistant",
        content: "This is a test AI response.",
        structuredOutput: null,
      },
    );
  });

  it("returns a standardized AI error", async () => {
    mockGenerateAIResponse.mockRejectedValue(
      new Error("Temporary provider failure"),
    );

    const response = await POST(
      createRequest({
        prompt: "Hello",
      }),
    );

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({
      success: false,
      error: "An unexpected error occurred.",
    });
  });

  it("streams AI response chunks and returns a completion event", async () => {
    const response = await POST(
      createRequest({
        prompt: "Hello AgentFlow",
        stream: true,
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toContain(
      "text/event-stream",
    );

    const responseText = await response.text();

    expect(responseText).toContain(
      '"type":"chunk","text":"This is a "',
    );

    expect(responseText).toContain(
      '"type":"chunk","text":"streamed test response."',
    );

    expect(responseText).toContain(
      '"type":"done","conversationId":null',
    );

    expect(mockStreamAIResponse).toHaveBeenCalledTimes(1);
    expect(mockGenerateAIResponse).not.toHaveBeenCalled();
  });

  it("persists the complete streamed response for an authenticated user", async () => {
    mockVerifySession.mockResolvedValue("user-123");
    vi.stubEnv("GEMINI_MODEL", "gemini-3.5-flash-lite");

    const response = await POST(
      createRequest({
        prompt: "Explain AgentFlow",
        stream: true,
      }),
    );

    expect(response.status).toBe(200);

    const responseText = await response.text();

    expect(responseText).toContain('"type":"done"');

    expect(mockAppendMessage).toHaveBeenCalledTimes(2);

    expect(mockAppendMessage).toHaveBeenNthCalledWith(
      1,
      "user-123",
      conversationId,
      {
        role: "user",
        content: "Explain AgentFlow",
      },
    );

    expect(mockAppendMessage).toHaveBeenNthCalledWith(
      2,
      "user-123",
      conversationId,
      {
        role: "assistant",
        content: "This is a streamed test response.",
        structuredOutput: null,
      },
    );
  });

    it("returns a streaming error without persisting an incomplete assistant response", async () => {
    mockVerifySession.mockResolvedValue("user-123");
    vi.stubEnv("GEMINI_MODEL", "gemini-3.5-flash-lite");

    mockStreamAIResponse.mockImplementation(async function* () {
      yield "Partial response";
      throw new Error("Temporary provider failure");
    });

    const response = await POST(
      createRequest({
        prompt: "Explain AgentFlow",
        stream: true,
      }),
    );

    expect(response.status).toBe(200);

    const responseText = await response.text();

    expect(responseText).toContain('"type":"chunk"');
    expect(responseText).toContain('"type":"error"');
    expect(responseText).toContain('"code":"AI_STREAM_FAILED"');

    // Only the user's message should be persisted.
    expect(mockAppendMessage).toHaveBeenCalledTimes(1);

    expect(mockAppendMessage).toHaveBeenCalledWith(
      "user-123",
      conversationId,
      {
        role: "user",
        content: "Explain AgentFlow",
      },
    );

    expect(responseText).not.toContain('"type":"done"');
  });
});
