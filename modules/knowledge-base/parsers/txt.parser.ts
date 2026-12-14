import type { ExtractedDocument } from "@/modules/knowledge-base/types/document.types";

/**
 * Extracts and normalizes UTF-8 text from a plain text (.txt) buffer.
 */
export async function parseTxtBuffer(
  buffer: Buffer,
): Promise<ExtractedDocument> {
  if (!buffer || buffer.length === 0) {
    throw new Error("TXT buffer is empty.");
  }

  // Reject buffers containing null bytes (likely binary files renamed to .txt).
  if (buffer.includes(0)) {
    throw new Error("Invalid TXT file: binary content detected.");
  }

  const text = buffer
    .toString("utf-8")
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (!text) {
    throw new Error("No extractable text found in TXT document.");
  }

  return {
    mimeType: "text/plain",
    pageCount: 1,
    fullText: text,
    pages: [{ pageNumber: 1, text }],
    metadata: {
      encoding: "utf-8",
    },
  };
}
