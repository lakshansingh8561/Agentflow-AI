import "server-only";

import { searchDocumentsByVector } from "@/modules/knowledge-base/services/vector-search.service";
import type {
  DocumentReference,
  DocumentSearchMatch,
} from "@/modules/knowledge-base/types/document.types";

const DEFAULT_MAX_CONTEXT_CHARS = 8000;
const SNIPPET_MAX_CHARS = 240;

export interface RetrievalRequest {
  userId: string;
  workspaceId: string;
  query: string;
  limit?: number;
  similarityThreshold?: number;
  documentIds?: string[];
  maxContextChars?: number;
}

export interface RetrievalResult {
  matches: DocumentSearchMatch[];
  references: DocumentReference[];
  contextText: string;
}

function buildSnippet(content: string): string {
  const cleaned = content.replace(/\s+/g, " ").trim();
  if (cleaned.length <= SNIPPET_MAX_CHARS) {
    return cleaned;
  }
  return `${cleaned.slice(0, SNIPPET_MAX_CHARS - 3)}...`;
}

/**
 * Retrieves relevant document chunks, ranks them by similarity,
 * applies a context character budget, and builds source references.
 */
export async function retrieveRelevantDocuments(
  request: RetrievalRequest,
): Promise<RetrievalResult> {
  const rawMatches = await searchDocumentsByVector({
    userId: request.userId,
    workspaceId: request.workspaceId,
    query: request.query,
    limit: request.limit ?? 5,
    similarityThreshold: request.similarityThreshold ?? 0.35,
    documentIds: request.documentIds,
  });

  if (rawMatches.length === 0) {
    return {
      matches: [],
      references: [],
      contextText: "",
    };
  }

  // Sort by highest similarity first and deduplicate by chunkId.
  const seenChunkIds = new Set<string>();
  const rankedMatches = [...rawMatches]
    .sort((a, b) => b.similarity - a.similarity)
    .filter((match) => {
      if (seenChunkIds.has(match.chunkId)) {
        return false;
      }
      seenChunkIds.add(match.chunkId);
      return true;
    });

  const maxChars = request.maxContextChars ?? DEFAULT_MAX_CONTEXT_CHARS;
  const selectedMatches: DocumentSearchMatch[] = [];
  const contextBlocks: string[] = [];
  let currentChars = 0;

  for (const match of rankedMatches) {
    const block = `[Source: ${match.documentName}, Page ${match.pageNumber}, Similarity: ${match.similarity.toFixed(2)}]\n${match.content}`;

    if (
      selectedMatches.length > 0 &&
      currentChars + block.length > maxChars
    ) {
      break;
    }

    selectedMatches.push(match);
    contextBlocks.push(block);
    currentChars += block.length + 2;
  }

  const references: DocumentReference[] = selectedMatches.map((match) => ({
    documentId: match.documentId,
    documentName: match.documentName,
    pageNumber: match.pageNumber,
    chunkIndex: match.chunkIndex,
    similarity: Number(match.similarity.toFixed(4)),
    snippet: buildSnippet(match.content),
  }));

  return {
    matches: selectedMatches,
    references,
    contextText: contextBlocks.join("\n\n---\n\n"),
  };
}
