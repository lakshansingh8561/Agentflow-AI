import { z } from "zod";

import { SUPPORTED_DOCUMENT_MIME_TYPES } from "@/modules/knowledge-base/types/document.types";

export const MAX_DOCUMENT_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export const SupportedDocumentMimeTypeSchema = z.enum(
  SUPPORTED_DOCUMENT_MIME_TYPES,
);

export const DocumentStatusSchema = z.enum([
  "pending",
  "processing",
  "ready",
  "failed",
]);

export const DocumentUploadInputSchema = z.object({
  workspaceId: z.string().uuid("A valid workspaceId UUID is required."),
  fileName: z
    .string()
    .trim()
    .min(1, "Document file name is required.")
    .max(255, "Document file name must be 255 characters or fewer."),
  mimeType: SupportedDocumentMimeTypeSchema,
  fileSize: z
    .number()
    .int()
    .positive("Document file cannot be empty.")
    .max(
      MAX_DOCUMENT_FILE_SIZE_BYTES,
      `Document file size must not exceed ${MAX_DOCUMENT_FILE_SIZE_BYTES / (1024 * 1024)} MB.`,
    ),
});

export const DocumentListQuerySchema = z.object({
  workspaceId: z.string().uuid("A valid workspaceId UUID is required."),
  status: DocumentStatusSchema.optional(),
  limit: z.number().int().min(1).max(100).default(50),
  offset: z.number().int().min(0).default(0),
});

export type DocumentUploadInput = z.infer<typeof DocumentUploadInputSchema>;
export type DocumentListQuery = z.infer<typeof DocumentListQuerySchema>;

const EXTENSION_TO_MIME_MAP: Record<string, (typeof SUPPORTED_DOCUMENT_MIME_TYPES)[number]> = {
  ".pdf": "application/pdf",
  ".docx":
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".txt": "text/plain",
};

/**
 * Resolves a supported MIME type from the declared MIME type or filename extension.
 */
export function resolveSupportedMimeType(
  declaredMimeType: string | undefined,
  fileName: string,
): (typeof SUPPORTED_DOCUMENT_MIME_TYPES)[number] | null {
  const normalized = declaredMimeType?.trim().toLowerCase();
  if (
    normalized &&
    (SUPPORTED_DOCUMENT_MIME_TYPES as readonly string[]).includes(normalized)
  ) {
    return normalized as (typeof SUPPORTED_DOCUMENT_MIME_TYPES)[number];
  }

  const lowerName = fileName.trim().toLowerCase();
  for (const [ext, mime] of Object.entries(EXTENSION_TO_MIME_MAP)) {
    if (lowerName.endsWith(ext)) {
      return mime;
    }
  }

  return null;
}
