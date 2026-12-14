import { describe, expect, it, vi } from "vitest";

const { mockQueryRaw, mockExecuteRaw } = vi.hoisted(() => ({
  mockQueryRaw: vi.fn(),
  mockExecuteRaw: vi.fn(),
}));

vi.mock("@/lib/security/with-user", () => ({
  withUser: vi.fn(async (_userId: string, cb: (tx: unknown) => Promise<unknown>) =>
    cb({
      $queryRaw: mockQueryRaw,
      $executeRaw: mockExecuteRaw,
    }),
  ),
}));

import {
  formatPgVectorLiteral,
  insertDocumentChunks,
  searchSimilarDocumentChunks,
} from "@/modules/knowledge-base/repositories/document-chunk.repository";
import { EMBEDDING_DIMENSIONS } from "@/modules/knowledge-base/providers/embedding/embedding.interface";

function createFakeVector(val = 0.01): number[] {
  return Array.from({ length: EMBEDDING_DIMENSIONS }, () => val);
}

describe("document-chunk.repository", () => {
  it("formats a 384-dim vector as a pgvector literal", () => {
    const literal = formatPgVectorLiteral(createFakeVector(0.5));
    expect(literal.startsWith("[0.5,0.5,")).toBe(true);
    expect(literal.endsWith("]")).toBe(true);
  });

  it("inserts chunks inside withUser and replaces prior chunks", async () => {
    mockExecuteRaw.mockResolvedValue(1);

    const inserted = await insertDocumentChunks({
      userId: "user-1",
      workspaceId: "11111111-1111-4111-8111-111111111111",
      documentId: "22222222-2222-4222-8222-222222222222",
      chunks: [
        {
          chunkIndex: 0,
          pageNumber: 1,
          content: "Refunds are processed within 14 days.",
          metadata: {
            documentName: "policy.pdf",
            mimeType: "application/pdf",
            charStart: 0,
            charEnd: 37,
          },
          embedding: createFakeVector(0.1),
        },
      ],
    });

    expect(inserted).toBe(1);
    expect(mockExecuteRaw).toHaveBeenCalledTimes(2);
  });

  it("maps pgvector match_document_chunks rows to DocumentSearchMatch", async () => {
    mockQueryRaw.mockResolvedValueOnce([
      {
        chunk_id: "c1",
        document_id: "d1",
        document_name: "refund-policy.pdf",
        page_number: 2,
        chunk_index: 3,
        content: "International customers receive a 30-day return window.",
        metadata: { charStart: 100, charEnd: 155 },
        similarity: 0.89,
      },
    ]);

    const results = await searchSimilarDocumentChunks({
      userId: "user-1",
      workspaceId: "11111111-1111-4111-8111-111111111111",
      queryEmbedding: createFakeVector(0.2),
      similarityThreshold: 0.35,
      limit: 5,
    });

    expect(results).toEqual([
      {
        chunkId: "c1",
        documentId: "d1",
        documentName: "refund-policy.pdf",
        pageNumber: 2,
        chunkIndex: 3,
        content: "International customers receive a 30-day return window.",
        metadata: { charStart: 100, charEnd: 155 },
        similarity: 0.89,
      },
    ]);
  });
});
