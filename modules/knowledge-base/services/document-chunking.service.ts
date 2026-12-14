import type {
  ExtractedDocument,
  TextChunk,
} from "@/modules/knowledge-base/types/document.types";

export interface ChunkingOptions {
  chunkSize?: number;
  chunkOverlap?: number;
  documentName: string;
}

const DEFAULT_CHUNK_SIZE = 800;
const DEFAULT_CHUNK_OVERLAP = 150;

/**
 * Finds a natural boundary (paragraph, newline, sentence, or space) near `maxEnd`
 * so chunks avoid cutting words in half whenever possible.
 */
function findSplitPoint(text: string, start: number, maxEnd: number): number {
  if (maxEnd >= text.length) {
    return text.length;
  }

  const minBreak = start + Math.floor((maxEnd - start) * 0.5);

  const paragraphBreak = text.lastIndexOf("\n\n", maxEnd);
  if (paragraphBreak >= minBreak) {
    return paragraphBreak + 2;
  }

  const lineBreak = text.lastIndexOf("\n", maxEnd);
  if (lineBreak >= minBreak) {
    return lineBreak + 1;
  }

  const sentenceBreak = Math.max(
    text.lastIndexOf(". ", maxEnd),
    text.lastIndexOf("? ", maxEnd),
    text.lastIndexOf("! ", maxEnd),
  );
  if (sentenceBreak >= minBreak) {
    return sentenceBreak + 2;
  }

  const spaceBreak = text.lastIndexOf(" ", maxEnd);
  if (spaceBreak >= minBreak) {
    return spaceBreak + 1;
  }

  return maxEnd;
}

/**
 * Splits an extracted document into overlapping chunks while preserving
 * page numbers and character offset metadata.
 */
export function chunkExtractedDocument(
  extracted: ExtractedDocument,
  options: ChunkingOptions,
): TextChunk[] {
  const chunkSize = options.chunkSize ?? DEFAULT_CHUNK_SIZE;
  const chunkOverlap = options.chunkOverlap ?? DEFAULT_CHUNK_OVERLAP;

  if (!Number.isInteger(chunkSize) || chunkSize < 50) {
    throw new Error("chunkSize must be an integer of at least 50 characters.");
  }

  if (
    !Number.isInteger(chunkOverlap) ||
    chunkOverlap < 0 ||
    chunkOverlap >= chunkSize
  ) {
    throw new Error(
      "chunkOverlap must be a non-negative integer smaller than chunkSize.",
    );
  }

  const chunks: TextChunk[] = [];
  let chunkIndex = 0;

  for (const page of extracted.pages) {
    const text = page.text.trim();
    if (!text) {
      continue;
    }

    let cursor = 0;

    while (cursor < text.length) {
      const targetEnd = Math.min(cursor + chunkSize, text.length);
      const splitEnd = findSplitPoint(text, cursor, targetEnd);
      const slice = text.slice(cursor, splitEnd).trim();

      if (slice.length > 0) {
        chunks.push({
          chunkIndex,
          pageNumber: page.pageNumber,
          content: slice,
          metadata: {
            documentName: options.documentName,
            mimeType: extracted.mimeType,
            charStart: cursor,
            charEnd: splitEnd,
          },
        });
        chunkIndex += 1;
      }

      if (splitEnd >= text.length) {
        break;
      }

      const nextCursor = Math.max(splitEnd - chunkOverlap, cursor + 1);
      cursor = nextCursor;
    }
  }

  if (chunks.length === 0) {
    throw new Error("Document produced no non-empty text chunks.");
  }

  return chunks;
}
