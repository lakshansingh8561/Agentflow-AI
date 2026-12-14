import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { verifySession } from "@/lib/security/session";
import { DocumentSearchInputSchema } from "@/modules/knowledge-base/schemas/document-chunk.schema";
import { retrieveRelevantDocuments } from "@/modules/knowledge-base/services/document-retrieval.service";
import { answerWithRag } from "@/modules/knowledge-base/services/rag.service";

const SearchRequestBodySchema = DocumentSearchInputSchema.extend({
  mode: z.enum(["rag", "search"]).default("rag"),
});

export async function POST(request: NextRequest) {
  try {
    const userId = await verifySession();
    if (!userId) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = SearchRequestBodySchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message ?? "Invalid search payload.",
        },
        { status: 400 },
      );
    }

    const {
      workspaceId,
      query,
      limit,
      similarityThreshold,
      documentIds,
      mode,
    } = parsed.data;

    if (mode === "search") {
      const retrieval = await retrieveRelevantDocuments({
        userId,
        workspaceId,
        query,
        limit,
        similarityThreshold,
        documentIds,
      });

      return NextResponse.json({
        success: true,
        mode: "search",
        matches: retrieval.matches,
        references: retrieval.references,
      });
    }

    const ragResult = await answerWithRag({
      userId,
      workspaceId,
      question: query,
      limit,
      similarityThreshold,
      documentIds,
    });

    return NextResponse.json({
      success: true,
      mode: "rag",
      answer: ragResult.answer,
      grounded: ragResult.grounded,
      references: ragResult.references,
      matches: ragResult.matches,
    });
  } catch (error) {
    console.error("Failed to execute knowledge-base search:", error);
    return NextResponse.json(
      { success: false, error: "Failed to search knowledge base" },
      { status: 500 },
    );
  }
}
