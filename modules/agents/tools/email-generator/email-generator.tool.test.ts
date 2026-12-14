import { beforeEach, describe, expect, it, vi } from "vitest";

import { generateAIResponse } from "@/modules/ai/services/ai.service";
import { emailGeneratorTool } from "@/modules/agents/tools/email-generator/email-generator.tool";

vi.mock("@/modules/ai/services/ai.service", () => ({
  generateAIResponse: vi.fn(),
}));

const testContext = {
  userId: "11111111-1111-4111-8111-111111111111",
  conversationId: "22222222-2222-4222-8222-222222222222",
};

const testInput = {
  recipientName: "Rahul Sharma",
  recipientEmail: "rahul@example.com",
  company: "Genpire",
  purpose: "Introduce our ecommerce solutions",
  context: "The recipient is interested in ecommerce solutions.",
  tone: "professional" as const,
};

const testEmail = {
  subject: "Explore Ecommerce Solutions for Your Business",
  body: "Hi Rahul,\n\nI would like to introduce our ecommerce solutions and discuss how they may support your business goals.\n\nBest regards",
  tone: "professional" as const,
};

describe("Email Generator Tool", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(generateAIResponse).mockResolvedValue({
      content: JSON.stringify(testEmail),
      model: "gemini-3.5-flash-lite",
      provider: "gemini",
    });
  });

  it("should generate an email successfully", async () => {
    const result = await emailGeneratorTool.execute(
      testInput,
      testContext,
    );

    expect(result).toEqual(testEmail);
    expect(generateAIResponse).toHaveBeenCalledOnce();
  });

  it("should pass recipient information and purpose to the AI service", async () => {
    await emailGeneratorTool.execute(testInput, testContext);

    expect(generateAIResponse).toHaveBeenCalledWith(
      expect.objectContaining({
        prompt: expect.stringContaining("Rahul Sharma"),
        responseFormat: "json",
        responseSchema: expect.any(Object),
        temperature: 0.5,
      }),
    );

    expect(generateAIResponse).toHaveBeenCalledWith(
      expect.objectContaining({
        prompt: expect.stringContaining("Genpire"),
      }),
    );

    expect(generateAIResponse).toHaveBeenCalledWith(
      expect.objectContaining({
        prompt: expect.stringContaining(
          "Introduce our ecommerce solutions",
        ),
      }),
    );
  });

  it("should support different email tones", async () => {
    const result = await emailGeneratorTool.execute(
      {
        ...testInput,
        tone: "friendly",
      },
      testContext,
    );

    expect(result.tone).toBe("friendly");
  });

  it("should apply the default professional tone", async () => {
    const parsedInput = emailGeneratorTool.inputSchema.parse({
      recipientName: "Rahul Sharma",
      purpose: "Introduce ecommerce solutions",
    });

    expect(parsedInput.tone).toBe("professional");

    const result = await emailGeneratorTool.execute(
      parsedInput,
      testContext,
    );

    expect(result.tone).toBe("professional");
  });

  it("should reject invalid input", async () => {
    await expect(
      emailGeneratorTool.inputSchema.parseAsync({
        recipientName: "",
        recipientEmail: "invalid-email",
        purpose: "",
      }),
    ).rejects.toThrow();

    expect(generateAIResponse).not.toHaveBeenCalled();
  });

  it("should reject malformed JSON returned by the AI service", async () => {
    vi.mocked(generateAIResponse).mockResolvedValue({
      content: "Invalid JSON response",
      model: "gemini-3.5-flash-lite",
      provider: "gemini",
    });

    await expect(
      emailGeneratorTool.execute(testInput, testContext),
    ).rejects.toThrow();
  });

  it("should reject invalid email output structure", async () => {
    vi.mocked(generateAIResponse).mockResolvedValue({
      content: JSON.stringify({
        subject: "",
        body: "Email body",
        tone: "professional",
      }),
      model: "gemini-3.5-flash-lite",
      provider: "gemini",
    });

    await expect(
      emailGeneratorTool.execute(testInput, testContext),
    ).rejects.toThrow();
  });

  it("should propagate AI service errors", async () => {
    vi.mocked(generateAIResponse).mockRejectedValue(
      new Error("Gemini service unavailable"),
    );

    await expect(
      emailGeneratorTool.execute(testInput, testContext),
    ).rejects.toThrow("Gemini service unavailable");
  });
});