import { describe, expect, it, vi } from "vitest";

const { mockGetText, mockDestroy } = vi.hoisted(() => ({
  mockGetText: vi.fn(),
  mockDestroy: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("pdf-parse", () => ({
  PDFParse: vi.fn().mockImplementation(() => ({
    getText: mockGetText,
    destroy: mockDestroy,
  })),
}));

const { mockExtractRawText } = vi.hoisted(() => ({
  mockExtractRawText: vi.fn(),
}));

vi.mock("mammoth", () => ({
  default: {
    extractRawText: mockExtractRawText,
  },
}));

import {
  DocumentUploadInputSchema,
  MAX_DOCUMENT_FILE_SIZE_BYTES,
  resolveSupportedMimeType,
} from "@/modules/knowledge-base/schemas/document.schema";
import { extractDocumentText } from "@/modules/knowledge-base/services/document-extraction.service";

describe("knowledge-base validation and parsers", () => {
  it("resolves supported MIME types by header or file extension", () => {
    expect(resolveSupportedMimeType("application/pdf", "policy.pdf")).toBe(
      "application/pdf",
    );
    expect(resolveSupportedMimeType("", "notes.txt")).toBe("text/plain");
    expect(resolveSupportedMimeType(undefined, "handbook.docx")).toBe(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    expect(resolveSupportedMimeType("image/png", "photo.png")).toBeNull();
  });

  it("validates upload metadata and rejects oversized files", () => {
    const valid = DocumentUploadInputSchema.safeParse({
      workspaceId: "11111111-1111-4111-8111-111111111111",
      fileName: "refund-policy.pdf",
      mimeType: "application/pdf",
      fileSize: 1024,
    });
    expect(valid.success).toBe(true);

    const oversized = DocumentUploadInputSchema.safeParse({
      workspaceId: "11111111-1111-4111-8111-111111111111",
      fileName: "huge.pdf",
      mimeType: "application/pdf",
      fileSize: MAX_DOCUMENT_FILE_SIZE_BYTES + 1,
    });
    expect(oversized.success).toBe(false);
  });

  it("extracts and normalizes TXT content while rejecting binary content", async () => {
    const result = await extractDocumentText(
      Buffer.from("\uFEFFLine 1\r\n\r\n\r\nLine 2  ", "utf-8"),
      "text/plain",
    );

    expect(result.pageCount).toBe(1);
    expect(result.fullText).toBe("Line 1\n\nLine 2");
    expect(result.pages).toEqual([{ pageNumber: 1, text: "Line 1\n\nLine 2" }]);

    await expect(
      extractDocumentText(Buffer.from([0x41, 0x00, 0x42]), "text/plain"),
    ).rejects.toThrow("binary content detected");
  });

  it("extracts DOCX content via mammoth", async () => {
    mockExtractRawText.mockResolvedValueOnce({
      value: "Refund policy\r\n\r\nInternational customers get 30 days.",
      messages: [],
    });

    const result = await extractDocumentText(
      Buffer.from("fake-docx"),
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );

    expect(result.pageCount).toBe(1);
    expect(result.fullText).toContain("International customers get 30 days.");
  });

  it("extracts per-page PDF text via pdf-parse and destroys parser", async () => {
    mockGetText.mockResolvedValueOnce({
      total: 2,
      text: "Page one text\n\nPage two text",
      pages: [
        { num: 1, text: "Page one text" },
        { num: 2, text: "Page two text" },
      ],
    });

    const result = await extractDocumentText(
      Buffer.from("%PDF-1.4"),
      "application/pdf",
    );

    expect(result.pageCount).toBe(2);
    expect(result.pages).toEqual([
      { pageNumber: 1, text: "Page one text" },
      { pageNumber: 2, text: "Page two text" },
    ]);
    expect(mockDestroy).toHaveBeenCalled();
  });
});
