import { describe, expect, it, vi } from "vitest";

const { mockSearchDocumentsByVector, mockAiGenerate } = vi.hoisted(() => ({
  mockSearchDocumentsByVector: vi.fn(),
  mockAiGenerate: vi.fn(),
}));

vi.mock("@/modules/knowledge-base/services/vector-search.service", () => ({
  searchDocumentsByVector: mockSearchDocumentsByVector,
}));

vi.mock("@/modules/ai/services/ai.service", () => ({
  generateAIResponse: mockAiGenerate,
}));

import { answerWithRag } from "@/modules/knowledge-base/services/rag.service";

describe("rag.service", () => {
  it("returns an ungrounded fallback without calling Gemini when no chunks match", async () => {
    mockSearchDocumentsByVector.mockResolvedValueOnce([]);

    const result = await answerWithRag({
      userId: "user-1",
      workspaceId: "11111111-1111-4111-8111-111111111111",
      question: "What is our refund policy?",
    });

    expect(result.grounded).toBe(false);
    expect(result.references).toEqual([]);
    expect(result.answer).toContain("could not find relevant information");
    expect(mockAiGenerate).not.toHaveBeenCalled();
  });

  it("generates a grounded Gemini response with document references", async () => {
    mockSearchDocumentsByVector.mockResolvedValueOnce([
      {
        chunkId: "c1",
        documentId: "d1",
        documentName: "refund-policy.pdf",
        pageNumber: 2,
        chunkIndex: 1,
        content: "International customers can request a refund within 30 days.",
        similarity: 0.91,
        metadata: {},
      },
    ]);

    mockAiGenerate.mockResolvedValueOnce({
      content: "International customers have 30 days to request a refund [refund-policy.pdf, p. 2].",
      model: "gemini-3.5-flash-lite",
      provider: "gemini",
    });

    const result = await answerWithRag({
      userId: "user-1",
      workspaceId: "11111111-1111-4111-8111-111111111111",
      question: "What is our refund policy for international customers?",
    });

    expect(result.grounded).toBe(true);
    expect(result.answer).toContain("[refund-policy.pdf, p. 2]");
    expect(result.references).toHaveLength(1);
    expect(result.references[0]?.documentName).toBe("refund-policy.pdf");
    expect(result.references[0]?.pageNumber).toBe(2);
    expect(mockAiGenerate).toHaveBeenCalledTimes(1);
  });
});
