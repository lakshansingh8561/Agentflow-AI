import "server-only";

import { searchSimilarDocumentChunks } from "@/modules/knowledge-base/repositories/document-chunk.repository";
import { DocumentSearchInputSchema } from "@/modules/knowledge-base/schemas/document-chunk.schema";
import { embeddingService } from "@/modules/knowledge-base/services/embedding.service";
import type { DocumentSearchMatch } from "@/modules/knowledge-base/types/document.types";

export interface VectorSearchParams {
  userId: string;
  workspaceId: string;
  query: string;
  limit?: number;
  similarityThreshold?: number;
  documentIds?: string[];
}

/**
 * Converts a natural-language query into a 384-dim embedding and performs
 * workspace-isolated pgvector cosine similarity search.
 */
export async function searchDocumentsByVector(
  params: VectorSearchParams,
): Promise<DocumentSearchMatch[]> {
  const validated = DocumentSearchInputSchema.parse({
    workspaceId: params.workspaceId,
    query: params.query,
    limit: params.limit,
    similarityThreshold: params.similarityThreshold,
    documentIds: params.documentIds,
  });

  const queryEmbedding = await embeddingService.embedQuery(validated.query);

  return searchSimilarDocumentChunks({
    userId: params.userId,
    workspaceId: validated.workspaceId,
    queryEmbedding,
    similarityThreshold: validated.similarityThreshold,
    limit: validated.limit,
    documentIds: validated.documentIds,
  });
}
