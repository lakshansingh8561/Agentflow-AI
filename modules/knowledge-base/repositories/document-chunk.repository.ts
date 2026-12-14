import "server-only";

import { Prisma } from "@/lib/generated/prisma/client";
import { withUser } from "@/lib/security/with-user";
import { validateEmbeddingVector } from "@/modules/knowledge-base/services/embedding.service";
import type {
  DocumentSearchMatch,
  EmbeddedChunk,
} from "@/modules/knowledge-base/types/document.types";

/**
 * Formats a validated 384-dimensional number array as a pgvector literal `[0.1,0.2,...]`.
 */
export function formatPgVectorLiteral(embedding: number[]): string {
  const validated = validateEmbeddingVector(embedding);
  return `[${validated.join(",")}]`;
}

export async function insertDocumentChunks(input: {
  userId: string;
  workspaceId: string;
  documentId: string;
  chunks: EmbeddedChunk[];
}): Promise<number> {
  if (input.chunks.length === 0) {
    return 0;
  }

  return withUser(input.userId, async (tx) => {
    // Replace any existing chunks for this document if re-indexed.
    await tx.$executeRaw`
      DELETE FROM public.document_chunks
      WHERE document_id = ${input.documentId}::uuid
    `;

    let inserted = 0;

    for (const chunk of input.chunks) {
      const vectorLiteral = formatPgVectorLiteral(chunk.embedding);
      const metadataJson = JSON.stringify(chunk.metadata);

      await tx.$executeRaw`
        INSERT INTO public.document_chunks (
          document_id,
          workspace_id,
          user_id,
          content,
          embedding,
          page_number,
          chunk_index,
          metadata
        )
        VALUES (
          ${input.documentId}::uuid,
          ${input.workspaceId}::uuid,
          ${input.userId}::uuid,
          ${chunk.content},
          ${vectorLiteral}::vector(384),
          ${chunk.pageNumber},
          ${chunk.chunkIndex},
          ${metadataJson}::jsonb
        )
      `;
      inserted += 1;
    }

    return inserted;
  });
}

interface RawMatchRow {
  chunk_id: string;
  document_id: string;
  document_name: string;
  page_number: number;
  chunk_index: number;
  content: string;
  metadata: Record<string, unknown>;
  similarity: number;
}

export async function searchSimilarDocumentChunks(input: {
  userId: string;
  workspaceId: string;
  queryEmbedding: number[];
  similarityThreshold: number;
  limit: number;
  documentIds?: string[];
}): Promise<DocumentSearchMatch[]> {
  const vectorLiteral = formatPgVectorLiteral(input.queryEmbedding);
  const documentIdsSql =
    input.documentIds && input.documentIds.length > 0
      ? Prisma.sql`ARRAY[${Prisma.join(
          input.documentIds.map((id) => Prisma.sql`${id}::uuid`),
        )}]`
      : Prisma.sql`NULL::uuid[]`;

  return withUser(input.userId, async (tx) => {
    const rows = await tx.$queryRaw<RawMatchRow[]>`
      SELECT
        chunk_id,
        document_id,
        document_name,
        page_number,
        chunk_index,
        content,
        metadata,
        similarity
      FROM public.match_document_chunks(
        ${input.workspaceId}::uuid,
        ${vectorLiteral}::vector(384),
        ${input.similarityThreshold}::double precision,
        ${input.limit}::integer,
        ${documentIdsSql}
      )
    `;

    return rows.map((row) => ({
      chunkId: row.chunk_id,
      documentId: row.document_id,
      documentName: row.document_name,
      pageNumber: Number(row.page_number),
      chunkIndex: Number(row.chunk_index),
      content: row.content,
      similarity: Number(row.similarity),
      metadata: row.metadata ?? {},
    }));
  });
}
