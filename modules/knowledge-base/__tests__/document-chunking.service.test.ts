import { describe, expect, it } from "vitest";

import { chunkExtractedDocument } from "@/modules/knowledge-base/services/document-chunking.service";
import type { ExtractedDocument } from "@/modules/knowledge-base/types/document.types";

describe("document-chunking.service", () => {
  it("chunks multi-page documents with overlap and preserves page numbers", () => {
    const page1Text = "A".repeat(450) + ". " + "B".repeat(450);
    const page2Text = "Second page policy details for international orders.";

    const extracted: ExtractedDocument = {
      mimeType: "application/pdf",
      pageCount: 2,
      fullText: `${page1Text}\n\n${page2Text}`,
      pages: [
        { pageNumber: 1, text: page1Text },
        { pageNumber: 2, text: page2Text },
      ],
      metadata: {},
    };

    const chunks = chunkExtractedDocument(extracted, {
      documentName: "refund-policy.pdf",
      chunkSize: 500,
      chunkOverlap: 100,
    });

    expect(chunks.length).toBeGreaterThanOrEqual(3);
    expect(chunks[0]?.pageNumber).toBe(1);
    expect(chunks[0]?.chunkIndex).toBe(0);
    expect(chunks[0]?.metadata.documentName).toBe("refund-policy.pdf");

    const lastChunk = chunks[chunks.length - 1]!;
    expect(lastChunk.pageNumber).toBe(2);
    expect(lastChunk.content).toContain("international orders");
    expect(lastChunk.chunkIndex).toBe(chunks.length - 1);
  });

  it("rejects invalid chunkSize or chunkOverlap configurations", () => {
    const doc: ExtractedDocument = {
      mimeType: "text/plain",
      pageCount: 1,
      fullText: "Hello world",
      pages: [{ pageNumber: 1, text: "Hello world" }],
      metadata: {},
    };

    expect(() =>
      chunkExtractedDocument(doc, {
        documentName: "a.txt",
        chunkSize: 10,
      }),
    ).toThrow("chunkSize");

    expect(() =>
      chunkExtractedDocument(doc, {
        documentName: "a.txt",
        chunkSize: 200,
        chunkOverlap: 200,
      }),
    ).toThrow("chunkOverlap");
  });
});
