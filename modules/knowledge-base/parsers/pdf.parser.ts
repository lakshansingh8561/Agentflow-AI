import { PDFParse } from "pdf-parse";

import type {
  ExtractedDocument,
  ExtractedPage,
} from "@/modules/knowledge-base/types/document.types";

function normalizePdfText(rawText: string): string {
  return rawText
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Extracts text per page from a PDF buffer using `pdf-parse` v2 (`PDFParse`).
 */
export async function parsePdfBuffer(
  buffer: Buffer,
): Promise<ExtractedDocument> {
  if (!buffer || buffer.length === 0) {
    throw new Error("PDF buffer is empty.");
  }

  const parser = new PDFParse({ data: buffer });

  try {
    const textResult = await parser.getText();
    const pages: ExtractedPage[] = (textResult.pages ?? [])
      .map((page) => ({
        pageNumber: page.num,
        text: normalizePdfText(page.text ?? ""),
      }))
      .filter((page) => page.text.length > 0);

    const fullText = normalizePdfText(
      pages.map((p) => p.text).join("\n\n") || textResult.text || "",
    );

    if (!fullText) {
      throw new Error("No extractable text found in PDF document.");
    }

    const normalizedPages =
      pages.length > 0 ? pages : [{ pageNumber: 1, text: fullText }];

    return {
      mimeType: "application/pdf",
      pageCount: textResult.total || normalizedPages.length,
      fullText,
      pages: normalizedPages,
      metadata: {
        totalPages: textResult.total || normalizedPages.length,
      },
    };
  } finally {
    await parser.destroy().catch(() => {});
  }
}
