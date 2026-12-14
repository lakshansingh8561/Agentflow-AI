import mammoth from "mammoth";

import type { ExtractedDocument } from "@/modules/knowledge-base/types/document.types";

/**
 * Normalizes extracted text by collapsing excessive blank lines and trimming.
 */
function normalizeText(rawText: string): string {
  return rawText
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Extracts raw text from a DOCX buffer using `mammoth`.
 * DOCX is flow-based without fixed physical pages, so content is mapped to page 1.
 */
export async function parseDocxBuffer(
  buffer: Buffer,
): Promise<ExtractedDocument> {
  if (!buffer || buffer.length === 0) {
    throw new Error("DOCX buffer is empty.");
  }

  const result = await mammoth.extractRawText({ buffer });
  const text = normalizeText(result.value ?? "");

  if (!text) {
    throw new Error("No extractable text found in DOCX document.");
  }

  return {
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    pageCount: 1,
    fullText: text,
    pages: [{ pageNumber: 1, text }],
    metadata: {
      messages: result.messages ?? [],
    },
  };
}
