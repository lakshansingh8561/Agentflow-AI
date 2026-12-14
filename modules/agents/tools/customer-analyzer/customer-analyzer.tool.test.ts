import { beforeEach, describe, expect, it, vi } from "vitest";

import { generateAIResponse } from "@/modules/ai/services/ai.service";
import { customerAnalyzerTool } from "@/modules/agents/tools/customer-analyzer/customer-analyzer.tool";

vi.mock("@/modules/ai/services/ai.service", () => ({
  generateAIResponse: vi.fn(),
}));

const testContext = {
  userId: "11111111-1111-4111-8111-111111111111",
  conversationId: "22222222-2222-4222-8222-222222222222",
};

const testInput = {
  name: "Rahul Sharma",
  email: "rahul@example.com",
  phone: "9876543210",
  company: "Genpire",
  notes: "Interested in ecommerce solutions.",
};

const testAnalysis = {
  summary: "Rahul Sharma is a potential customer interested in ecommerce solutions.",
  customerNeeds: [
    "Ecommerce solutions",
    "Business growth support",
  ],
  opportunities: [
    "Explore an ecommerce platform requirement.",
  ],
  engagementStrategy:
    "Arrange a discovery conversation to understand business requirements.",
  recommendedActions: [
    {
      action: "Schedule an introductory call.",
      priority: "high" as const,
      reason: "Understand the customer's ecommerce requirements.",
    },
  ],
  confidence: "medium" as const,
};

describe("Customer Analyzer Tool", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(generateAIResponse).mockResolvedValue({
      content: JSON.stringify(testAnalysis),
      model: "gemini-3.5-flash-lite",
      provider: "gemini",
    });
  });

  it("should generate customer analysis successfully", async () => {
    const result = await customerAnalyzerTool.execute(
      testInput,
      testContext,
    );

    expect(result).toEqual(testAnalysis);
    expect(generateAIResponse).toHaveBeenCalledOnce();
  });

  it("should pass customer information to the AI service", async () => {
    await customerAnalyzerTool.execute(testInput, testContext);

    expect(generateAIResponse).toHaveBeenCalledWith(
      expect.objectContaining({
        prompt: expect.stringContaining("Rahul Sharma"),
        responseFormat: "json",
        responseSchema: expect.any(Object),
        temperature: 0.3,
      }),
    );

    expect(generateAIResponse).toHaveBeenCalledWith(
      expect.objectContaining({
        prompt: expect.stringContaining("Genpire"),
      }),
    );
  });

  it("should include instructions against inventing customer information", async () => {
    await customerAnalyzerTool.execute(testInput, testContext);

    expect(generateAIResponse).toHaveBeenCalledWith(
      expect.objectContaining({
        systemInstruction: expect.stringContaining(
          "Never invent customer details",
        ),
      }),
    );
  });

  it("should reject invalid customer input", async () => {
    await expect(
      customerAnalyzerTool.inputSchema.parseAsync({
        name: "",
        email: "invalid-email",
      }),
    ).rejects.toThrow();

    expect(generateAIResponse).not.toHaveBeenCalled();
  });

  it("should reject malformed JSON returned by the AI service", async () => {
    vi.mocked(generateAIResponse).mockResolvedValue({
      content: "This is not valid JSON",
      model: "gemini-3.5-flash-lite",
      provider: "gemini",
    });

    await expect(
      customerAnalyzerTool.execute(testInput, testContext),
    ).rejects.toThrow();

  });

  it("should reject an invalid AI output structure", async () => {
    vi.mocked(generateAIResponse).mockResolvedValue({
      content: JSON.stringify({
        summary: "Customer summary",
        confidence: "unknown",
      }),
      model: "gemini-3.5-flash-lite",
      provider: "gemini",
    });

    await expect(
      customerAnalyzerTool.execute(testInput, testContext),
    ).rejects.toThrow();
  });

  it("should propagate AI service errors", async () => {
    vi.mocked(generateAIResponse).mockRejectedValue(
      new Error("Gemini service unavailable"),
    );

    await expect(
      customerAnalyzerTool.execute(testInput, testContext),
    ).rejects.toThrow("Gemini service unavailable");
  });
});