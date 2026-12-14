import { z } from "zod";

export const DocumentSearchInputSchema = z.object({
  workspaceId: z.string().uuid("A valid workspaceId UUID is required."),
  query: z
    .string()
    .trim()
    .min(1, "Search query is required.")
    .max(2000, "Search query must be 2000 characters or fewer."),
  limit: z.number().int().min(1).max(20).default(5),
  similarityThreshold: z.number().min(0).max(1).default(0.35),
  documentIds: z.array(z.string().uuid()).max(20).optional(),
});

export type DocumentSearchInput = z.infer<typeof DocumentSearchInputSchema>;
