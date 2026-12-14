
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockGenerate } = vi.hoisted(() => ({
  mockGenerate: vi.fn(),
}));

vi.mock("@/modules/ai/providers/gemini.provider", () => ({
  geminiProvider: {
    generate: mockGenerate,
  },
}));

import { generateAIResponse } from "./ai.service";
import { AIError } from "@/modules/ai/utils/ai-error";

const validProviderResponse = {
  content: "Test AI response",
  model: "gemini-3.5-flash-lite",
  provider: "gemini" as const,
};

describe("generateAIResponse", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGenerate.mockResolvedValue(validProviderResponse);
  });

  it("generates a response using the default system prompt", async () => {
    const result = await generateAIResponse({
      prompt: "Hello AgentFlow",
    });

    expect(result).toEqual(validProviderResponse);
    expect(mockGenerate).toHaveBeenCalledWith(
      expect.objectContaining({
        prompt: "Hello AgentFlow",
        systemInstruction: expect.stringContaining("AgentFlow AI"),
        responseFormat: "text",
      }),
    );
  });

  it("uses a custom system instruction when supplied", async () => {
    await generateAIResponse({
      prompt: "Summarize my business",
      systemInstruction: "You are a business analyst.",
    });

    expect(mockGenerate).toHaveBeenCalledWith(
      expect.objectContaining({
        systemInstruction: "You are a business analyst.",
      }),
    );
  });

  it("resolves a prompt template using supplied variables", async () => {
    await generateAIResponse({
      prompt: "",
      promptTemplateName: "businessSummary",
      promptVariables: {
        businessName: "Genpire",
        industry: "E-commerce",
        description: "Solutions for creators",
      },
    });

    const providerRequest = mockGenerate.mock.calls[0][0];

    expect(providerRequest.prompt).toContain("Genpire");
    expect(providerRequest.prompt).toContain("E-commerce");
    expect(providerRequest.prompt).toContain("Solutions for creators");
  });

  it("rejects a template when required variables are missing", async () => {
    await expect(
      generateAIResponse({
        prompt: "",
        promptTemplateName: "businessSummary",
        promptVariables: {
          businessName: "Genpire",
        },
      }),
    ).rejects.toMatchObject({
      code: "PROMPT_VALIDATION_FAILED",
      statusCode: 400,
    });

    expect(mockGenerate).not.toHaveBeenCalled();
  });

  it("rejects an unknown prompt template", async () => {
    await expect(
      generateAIResponse({
        prompt: "Hello",
        promptTemplateName: "unknownTemplate",
      }),
    ).rejects.toMatchObject({
      code: "PROMPT_TEMPLATE_NOT_FOUND",
      statusCode: 404,
    });

    expect(mockGenerate).not.toHaveBeenCalled();
  });

  it("includes only the latest 20 conversation messages", async () => {
    const conversationHistory = Array.from(
      { length: 22 },
      (_, index) => ({
        role: index % 2 === 0 ? "user" as const : "assistant" as const,
        content: `Message ${index + 1}`,
      }),
    );

    await generateAIResponse({
      prompt: "Continue",
      conversationHistory,
    });

    const providerPrompt = mockGenerate.mock.calls[0][0].prompt;

    expect(providerPrompt).toContain("Message 3");
    expect(providerPrompt).toContain("Message 22");
    expect(providerPrompt).not.toContain("Message 1\n");
    expect(providerPrompt).not.toContain("Message 2\n");
  });

  it("truncates individual conversation messages to 8000 characters", async () => {
    const longMessage = "A".repeat(9000);

    await generateAIResponse({
      prompt: "Continue",
      conversationHistory: [
        {
          role: "user",
          content: longMessage,
        },
      ],
    });

    const providerPrompt = mockGenerate.mock.calls[0][0].prompt;

    expect(providerPrompt).toContain("A".repeat(8000));
    expect(providerPrompt).not.toContain("A".repeat(8001));
  });

  it("applies request-specific generation settings", async () => {
    await generateAIResponse({
      prompt: "Hello",
      temperature: 0.2,
      maxOutputTokens: 500,
      responseFormat: "json",
    });

    expect(mockGenerate).toHaveBeenCalledWith(
      expect.objectContaining({
        temperature: 0.2,
        maxOutputTokens: 500,
        responseFormat: "json",
      }),
    );
  });

  it("rejects an invalid provider response", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    mockGenerate.mockResolvedValue({
      content: "Invalid response",
      model: "",
      provider: "unknown",
    });

    try {
      await expect(
        generateAIResponse({
          prompt: "Hello",
        }),
      ).rejects.toMatchObject({
        code: "AI_RESPONSE_VALIDATION_FAILED",
        statusCode: 502,
      });
    } finally {
      consoleError.mockRestore();
    }
  });

  it("rejects an empty provider response", async () => {
    mockGenerate.mockResolvedValue({
      ...validProviderResponse,
      content: "   ",
    });

    await expect(
      generateAIResponse({
        prompt: "Hello",
      }),
    ).rejects.toMatchObject({
      code: "AI_EMPTY_RESPONSE",
      statusCode: 502,
      message:
        "The AI service returned an empty response. Please try again.",
    });
  });

  it("rejects invalid structured JSON output", async () => {
    mockGenerate.mockResolvedValue({
      ...validProviderResponse,
      content: '{"businessName": 123}',
    });

    await expect(
      generateAIResponse({
        prompt: "Return business details",
        responseFormat: "json",
        responseSchema: {
          type: "object",
          properties: {
            businessName: { type: "string" },
          },
          required: ["businessName"],
          additionalProperties: false,
        },
      }),
    ).rejects.toMatchObject({
      code: "AI_STRUCTURED_OUTPUT_VALIDATION_FAILED",
      statusCode: 502,
    });
  });

  it("normalizes unexpected provider errors", async () => {
    mockGenerate.mockRejectedValue(new Error("Provider unavailable"));

    await expect(
      generateAIResponse({
        prompt: "Hello",
      }),
    ).rejects.toMatchObject({
      code: "AI_GENERATION_FAILED",
      statusCode: 500,
      message: "Unable to generate an AI response. Please try again.",
    });
  });

  it("preserves known AI errors", async () => {
    const providerError = new AIError(
      "Provider rate limit exceeded",
      "RATE_LIMIT_EXCEEDED",
      429,
    );

    mockGenerate.mockRejectedValue(providerError);

    await expect(
      generateAIResponse({
        prompt: "Hello",
      }),
    ).rejects.toMatchObject({
      code: "RATE_LIMIT_EXCEEDED",
      statusCode: 429,
      message: "Provider rate limit exceeded",
    });
  });
});
