import "server-only";

import { randomUUID } from "node:crypto";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  assertWorkspaceMembership,
  createDocumentRecord,
  deleteDocumentById,
  updateDocumentStatus,
} from "@/modules/knowledge-base/repositories/document.repository";
import { insertDocumentChunks } from "@/modules/knowledge-base/repositories/document-chunk.repository";
import {
  DocumentUploadInputSchema,
  resolveSupportedMimeType,
} from "@/modules/knowledge-base/schemas/document.schema";
import { chunkExtractedDocument } from "@/modules/knowledge-base/services/document-chunking.service";
import { extractDocumentText } from "@/modules/knowledge-base/services/document-extraction.service";
import { embeddingService } from "@/modules/knowledge-base/services/embedding.service";
import type { DocumentRecord } from "@/modules/knowledge-base/types/document.types";

function getStorageBucketName(): string {
  return process.env.SUPABASE_STORAGE_BUCKET?.trim() || "knowledge-base";
}

function sanitizeFileName(fileName: string): string {
  return fileName
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .slice(0, 120);
}

export interface UploadAndProcessDocumentInput {
  userId: string;
  workspaceId: string;
  fileName: string;
  declaredMimeType?: string;
  buffer: Buffer;
}

/**
 * Validates, stores in Supabase Storage, extracts text, chunks, embeds,
 * and indexes a business document into pgvector.
 */
export async function uploadAndProcessDocument(
  input: UploadAndProcessDocumentInput,
): Promise<DocumentRecord> {
  const mimeType = resolveSupportedMimeType(
    input.declaredMimeType,
    input.fileName,
  );

  if (!mimeType) {
    throw new Error(
      "Unsupported file type. Only PDF, DOCX, and TXT files are supported.",
    );
  }

  const validated = DocumentUploadInputSchema.parse({
    workspaceId: input.workspaceId,
    fileName: input.fileName,
    mimeType,
    fileSize: input.buffer.length,
  });

  // Enforce workspace membership before any Storage or DB mutation.
  await assertWorkspaceMembership(input.userId, validated.workspaceId);

  const documentId = randomUUID();
  const safeName = sanitizeFileName(validated.fileName) || "document";
  const filePath = `${validated.workspaceId}/${documentId}/${safeName}`;
  const bucket = getStorageBucketName();

  const supabase = createSupabaseAdminClient();
  const { error: uploadError } = await supabase.storage
    .from(bucket)
    .upload(filePath, input.buffer, {
      contentType: validated.mimeType,
      upsert: false,
    });

  if (uploadError) {
    throw new Error(
      `Failed to upload document to Supabase Storage: ${uploadError.message}`,
    );
  }

  await createDocumentRecord({
    id: documentId,
    userId: input.userId,
    workspaceId: validated.workspaceId,
    name: validated.fileName,
    filePath,
    mimeType: validated.mimeType,
    fileSize: validated.fileSize,
    status: "processing",
  });

  try {
    const extracted = await extractDocumentText(
      input.buffer,
      validated.mimeType,
    );

    const chunks = chunkExtractedDocument(extracted, {
      documentName: validated.fileName,
    });

    const embeddedChunks = await embeddingService.embedChunks(chunks);

    const insertedCount = await insertDocumentChunks({
      userId: input.userId,
      workspaceId: validated.workspaceId,
      documentId,
      chunks: embeddedChunks,
    });

    return await updateDocumentStatus({
      userId: input.userId,
      documentId,
      status: "ready",
      pageCount: extracted.pageCount,
      chunkCount: insertedCount,
      errorMessage: null,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Document processing failed.";

    await updateDocumentStatus({
      userId: input.userId,
      documentId,
      status: "failed",
      errorMessage: message,
    }).catch(() => {});

    throw error;
  }
}

/**
 * Deletes a document record (cascading chunks) and removes its original file
 * from Supabase Storage.
 */
export async function deleteDocumentAndAssets(
  userId: string,
  documentId: string,
): Promise<DocumentRecord | null> {
  const deleted = await deleteDocumentById(userId, documentId);
  if (!deleted) {
    return null;
  }

  const bucket = getStorageBucketName();
  const supabase = createSupabaseAdminClient();
  const { error: removeError } = await supabase.storage
    .from(bucket)
    .remove([deleted.filePath]);

  if (removeError) {
    console.warn(
      `Document ${documentId} deleted from DB, but storage cleanup failed:`,
      removeError.message,
    );
  }

  return deleted;
}
