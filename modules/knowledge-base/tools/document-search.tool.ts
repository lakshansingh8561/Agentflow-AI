import { z } from "zod";

import type { AgentTool } from "@/modules/agents/registry/tool.types";
import { retrieveRelevantDocuments } from "@/modules/knowledge-base/services/document-retrieval.service";

const DocumentSearchToolInputSchema = z.object({
  workspaceId: z.string().uuid("A valid workspaceId UUID is required."),
  query: z
    .string()
    .trim()
    .min(1, "Search query is required.")
    .max(2000, "Search query must be 2000 characters or fewer."),
  limit: z.number().int().min(1).max(10).default(5),
  similarityThreshold: z.number().min(0).max(1).default(0.35),
  documentIds: z.array(z.string().uuid()).max(20).optional(),
});

const DocumentSearchToolOutputSchema = z.object({
  matches: z.array(
    z.object({
      chunkId: z.string(),
      documentId: z.string(),
      documentName: z.string(),
      pageNumber: z.number().int().positive(),
      chunkIndex: z.number().int().nonnegative(),
      content: z.string(),
      similarity: z.number(),
    }),
  ),
  references: z.array(
    z.object({
      documentId: z.string(),
      documentName: z.string(),
      pageNumber: z.number().int().positive(),
      chunkIndex: z.number().int().nonnegative(),
      similarity: z.number(),
      snippet: z.string(),
    }),
  ),
  count: z.number().int().nonnegative(),
  message: z.string().optional(),
});

export const documentSearchTool: AgentTool<
  typeof DocumentSearchToolInputSchema,
  typeof DocumentSearchToolOutputSchema
> = {
  metadata: {
    name: "document_search",
    description:
      "Search uploaded business documents (PDF, DOCX, TXT) in an authorized workspace using semantic similarity and return relevant excerpts with page references.",
    category: "knowledge_base",
    tags: ["documents", "knowledge-base", "rag", "search", "citations"],
    riskLevel: "low",
    requiredPermissions: ["documents:read"],
    requiresApproval: false,
  },

  inputSchema: DocumentSearchToolInputSchema,
  outputSchema: DocumentSearchToolOutputSchema,

  async execute(input, context) {
    const retrieval = await retrieveRelevantDocuments({
      userId: context.userId,
      workspaceId: input.workspaceId,
      query: input.query,
      limit: input.limit,
      similarityThreshold: input.similarityThreshold,
      documentIds: input.documentIds,
    });

    if (retrieval.matches.length === 0) {
      return {
        matches: [],
        references: [],
        count: 0,
        message:
          "No relevant document sections matched the query in this workspace.",
      };
    }

    return {
      matches: retrieval.matches.map((m) => ({
        chunkId: m.chunkId,
        documentId: m.documentId,
        documentName: m.documentName,
        pageNumber: m.pageNumber,
        chunkIndex: m.chunkIndex,
        content: m.content,
        similarity: m.similarity,
      })),
      references: retrieval.references,
      count: retrieval.matches.length,
    };
  },
};
