import "server-only";

import { generateAIResponse } from "@/modules/ai/services/ai.service";
import {
  buildRagUserPrompt,
  RAG_SYSTEM_INSTRUCTION,
} from "@/modules/knowledge-base/prompts/rag.prompt";
import { retrieveRelevantDocuments } from "@/modules/knowledge-base/services/document-retrieval.service";
import type {
  DocumentReference,
  DocumentSearchMatch,
} from "@/modules/knowledge-base/types/document.types";

export interface RagQueryInput {
  userId: string;
  workspaceId: string;
  question: string;
  limit?: number;
  similarityThreshold?: number;
  documentIds?: string[];
}

export interface RagQueryResult {
  answer: string;
  grounded: boolean;
  references: DocumentReference[];
  matches: DocumentSearchMatch[];
}

const NO_CONTEXT_FALLBACK =
  "I could not find relevant information in the uploaded workspace documents to answer this question.";

/**
 * Answers a user question using pgvector semantic retrieval + Gemini generation,
 * returning grounded citations and preventing unsupported hallucinations.
 */
export async function answerWithRag(
  input: RagQueryInput,
): Promise<RagQueryResult> {
  const retrieval = await retrieveRelevantDocuments({
    userId: input.userId,
    workspaceId: input.workspaceId,
    query: input.question,
    limit: input.limit ?? 5,
    similarityThreshold: input.similarityThreshold ?? 0.35,
    documentIds: input.documentIds,
  });

  if (retrieval.matches.length === 0 || !retrieval.contextText.trim()) {
    return {
      answer: NO_CONTEXT_FALLBACK,
      grounded: false,
      references: [],
      matches: [],
    };
  }

  const aiResponse = await generateAIResponse({
    prompt: buildRagUserPrompt(input.question, retrieval.contextText),
    systemInstruction: RAG_SYSTEM_INSTRUCTION,
    responseFormat: "text",
    temperature: 0.2,
  });

  return {
    answer: aiResponse.content.trim(),
    grounded: true,
    references: retrieval.references,
    matches: retrieval.matches,
  };
}
