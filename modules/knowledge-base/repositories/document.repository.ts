import "server-only";

import { withUser } from "@/lib/security/with-user";
import type {
  DocumentRecord,
  DocumentStatus,
  SupportedDocumentMimeType,
} from "@/modules/knowledge-base/types/document.types";

interface DbDocumentRow {
  id: string;
  user_id: string;
  workspace_id: string;
  name: string;
  file_path: string;
  mime_type: string;
  file_size: number;
  status: string;
  error_message: string | null;
  page_count: number | null;
  chunk_count: number;
  created_at: Date;
  updated_at: Date;
}

function mapDocumentRow(row: DbDocumentRow): DocumentRecord {
  return {
    id: row.id,
    userId: row.user_id,
    workspaceId: row.workspace_id,
    name: row.name,
    filePath: row.file_path,
    mimeType: row.mime_type as SupportedDocumentMimeType,
    fileSize: row.file_size,
    status: row.status as DocumentStatus,
    errorMessage: row.error_message,
    pageCount: row.page_count,
    chunkCount: row.chunk_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function assertWorkspaceMembership(
  userId: string,
  workspaceId: string,
): Promise<void> {
  const isMember = await withUser(userId, async (tx) => {
    const rows = await tx.$queryRaw<Array<{ is_member: boolean }>>`
      SELECT public.is_workspace_member(${workspaceId}::uuid) AS is_member
    `;
    return rows[0]?.is_member === true;
  });

  if (!isMember) {
    throw new Error("User is not a member of the specified workspace.");
  }
}

export async function createDocumentRecord(input: {
  id?: string;
  userId: string;
  workspaceId: string;
  name: string;
  filePath: string;
  mimeType: SupportedDocumentMimeType;
  fileSize: number;
  status?: DocumentStatus;
}): Promise<DocumentRecord> {
  return withUser(input.userId, async (tx) => {
    const created = await tx.documents.create({
      data: {
        ...(input.id ? { id: input.id } : {}),
        user_id: input.userId,
        workspace_id: input.workspaceId,
        name: input.name,
        file_path: input.filePath,
        mime_type: input.mimeType,
        file_size: input.fileSize,
        status: input.status ?? "pending",
      },
    });

    return mapDocumentRow(created);
  });
}

export async function updateDocumentStatus(input: {
  userId: string;
  documentId: string;
  status: DocumentStatus;
  pageCount?: number | null;
  chunkCount?: number;
  errorMessage?: string | null;
}): Promise<DocumentRecord> {
  return withUser(input.userId, async (tx) => {
    const updated = await tx.documents.update({
      where: { id: input.documentId },
      data: {
        status: input.status,
        ...(input.pageCount !== undefined ? { page_count: input.pageCount } : {}),
        ...(input.chunkCount !== undefined ? { chunk_count: input.chunkCount } : {}),
        ...(input.errorMessage !== undefined
          ? { error_message: input.errorMessage }
          : {}),
        updated_at: new Date(),
      },
    });

    return mapDocumentRow(updated);
  });
}

export async function listWorkspaceDocuments(input: {
  userId: string;
  workspaceId: string;
  status?: DocumentStatus;
  limit?: number;
  offset?: number;
}): Promise<DocumentRecord[]> {
  return withUser(input.userId, async (tx) => {
    const rows = await tx.documents.findMany({
      where: {
        workspace_id: input.workspaceId,
        ...(input.status ? { status: input.status } : {}),
      },
      orderBy: { created_at: "desc" },
      take: input.limit ?? 50,
      skip: input.offset ?? 0,
    });

    return rows.map(mapDocumentRow);
  });
}

export async function getDocumentById(
  userId: string,
  documentId: string,
): Promise<DocumentRecord | null> {
  return withUser(userId, async (tx) => {
    const row = await tx.documents.findUnique({
      where: { id: documentId },
    });

    return row ? mapDocumentRow(row) : null;
  });
}

export async function deleteDocumentById(
  userId: string,
  documentId: string,
): Promise<DocumentRecord | null> {
  return withUser(userId, async (tx) => {
    const existing = await tx.documents.findUnique({
      where: { id: documentId },
    });

    if (!existing) {
      return null;
    }

    await tx.documents.delete({
      where: { id: documentId },
    });

    return mapDocumentRow(existing);
  });
}
