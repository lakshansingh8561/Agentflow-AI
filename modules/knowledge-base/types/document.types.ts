export const SUPPORTED_DOCUMENT_MIME_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
] as const;

export type SupportedDocumentMimeType =
  (typeof SUPPORTED_DOCUMENT_MIME_TYPES)[number];

export type DocumentStatus = "pending" | "processing" | "ready" | "failed";

export interface ExtractedPage {
  pageNumber: number;
  text: string;
}

export interface ExtractedDocument {
  mimeType: SupportedDocumentMimeType;
  pageCount: number;
  fullText: string;
  pages: ExtractedPage[];
  metadata: Record<string, unknown>;
}

export interface DocumentChunkMetadata {
  documentName: string;
  mimeType: SupportedDocumentMimeType;
  charStart: number;
  charEnd: number;
}

export interface TextChunk {
  chunkIndex: number;
  pageNumber: number;
  content: string;
  metadata: DocumentChunkMetadata;
}

export interface EmbeddedChunk extends TextChunk {
  embedding: number[];
}

export interface DocumentRecord {
  id: string;
  userId: string;
  workspaceId: string;
  name: string;
  filePath: string;
  mimeType: SupportedDocumentMimeType;
  fileSize: number;
  status: DocumentStatus;
  errorMessage: string | null;
  pageCount: number | null;
  chunkCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface DocumentSearchMatch {
  chunkId: string;
  documentId: string;
  documentName: string;
  pageNumber: number;
  chunkIndex: number;
  content: string;
  similarity: number;
  metadata: Record<string, unknown>;
}

export interface DocumentReference {
  documentId: string;
  documentName: string;
  pageNumber: number;
  chunkIndex: number;
  similarity: number;
  snippet: string;
}
