import { describe, expect, it, vi } from "vitest";

const { mockRetrieveRelevantDocuments } = vi.hoisted(() => {
  process.env.GEMINI_API_KEY = process.env.GEMINI_API_KEY || "test-gemini-key";
  return {
    mockRetrieveRelevantDocuments: vi.fn(),
  };
});

vi.mock("@/modules/knowledge-base/services/document-retrieval.service", () => ({
  retrieveRelevantDocuments: mockRetrieveRelevantDocuments,
}));

import { registerBusinessTools } from "@/modules/agents/registry/register-business-tools";
import { toolRegistry } from "@/modules/agents/registry/tool-registry";
import { documentSearchTool } from "@/modules/knowledge-base/tools/document-search.tool";

describe("document_search agent tool", () => {
  it("registers document_search in the business tool registry", () => {
    registerBusinessTools();
    expect(toolRegistry.has("document_search")).toBe(true);
    expect(documentSearchTool.metadata.requiredPermissions).toEqual([
      "documents:read",
    ]);
    expect(documentSearchTool.metadata.requiresApproval).toBe(false);
  });

  it("returns matches and formatted references for valid queries", async () => {
    mockRetrieveRelevantDocuments.mockResolvedValueOnce({
      matches: [
        {
          chunkId: "c1",
          documentId: "d1",
          documentName: "refund-policy.pdf",
          pageNumber: 2,
          chunkIndex: 0,
          content: "International customers have a 30-day refund window.",
          similarity: 0.92,
          metadata: {},
        },
      ],
      references: [
        {
          documentId: "d1",
          documentName: "refund-policy.pdf",
          pageNumber: 2,
          chunkIndex: 0,
          similarity: 0.92,
          snippet: "International customers have a 30-day refund window.",
        },
      ],
      contextText: "[Source: refund-policy.pdf, Page 2] ...",
    });

    const parsedInput = documentSearchTool.inputSchema.parse({
      workspaceId: "11111111-1111-4111-8111-111111111111",
      query: "international refund policy",
    });

    const output = await documentSearchTool.execute(parsedInput, {
      userId: "user-1",
      conversationId: "conv-1",
    });

    const validatedOutput = documentSearchTool.outputSchema.parse(output);
    expect(validatedOutput.count).toBe(1);
    expect(validatedOutput.references[0]?.documentName).toBe(
      "refund-policy.pdf",
    );
    expect(validatedOutput.references[0]?.pageNumber).toBe(2);
  });

  it("handles missing or irrelevant search results gracefully", async () => {
    mockRetrieveRelevantDocuments.mockResolvedValueOnce({
      matches: [],
      references: [],
      contextText: "",
    });

    const parsedInput = documentSearchTool.inputSchema.parse({
      workspaceId: "11111111-1111-4111-8111-111111111111",
      query: "unrelated topic",
    });

    const output = await documentSearchTool.execute(parsedInput, {
      userId: "user-1",
      conversationId: "conv-1",
    });

    expect(output.count).toBe(0);
    expect(output.references).toEqual([]);
    expect(output.message).toContain("No relevant document sections");
  });
});
