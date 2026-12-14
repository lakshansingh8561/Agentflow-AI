import { parseDocxBuffer } from "@/modules/knowledge-base/parsers/docx.parser";
import { parsePdfBuffer } from "@/modules/knowledge-base/parsers/pdf.parser";
import { parseTxtBuffer } from "@/modules/knowledge-base/parsers/txt.parser";
import type {
  ExtractedDocument,
  SupportedDocumentMimeType,
} from "@/modules/knowledge-base/types/document.types";

/**
 * Extracts normalized text and page metadata from a supported document buffer.
 */
export async function extractDocumentText(
  buffer: Buffer,
  mimeType: SupportedDocumentMimeType,
): Promise<ExtractedDocument> {
  switch (mimeType) {
    case "application/pdf":
      return parsePdfBuffer(buffer);
    case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
      return parseDocxBuffer(buffer);
    case "text/plain":
      return parseTxtBuffer(buffer);
    default: {
      const exhaustiveCheck: never = mimeType;
      throw new Error(`Unsupported document MIME type: ${String(exhaustiveCheck)}`);
    }
  }
}
