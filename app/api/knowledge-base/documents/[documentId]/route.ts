import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { verifySession } from "@/lib/security/session";
import { getDocumentById } from "@/modules/knowledge-base/repositories/document.repository";
import { deleteDocumentAndAssets } from "@/modules/knowledge-base/services/document-upload.service";

const DocumentIdSchema = z.string().uuid("Invalid documentId UUID.");

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ documentId: string }> },
) {
  try {
    const userId = await verifySession();
    if (!userId) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const { documentId } = await context.params;
    const parsedId = DocumentIdSchema.safeParse(documentId);
    if (!parsedId.success) {
      return NextResponse.json(
        { success: false, error: "Invalid documentId UUID." },
        { status: 400 },
      );
    }

    const document = await getDocumentById(userId, parsedId.data);
    if (!document) {
      return NextResponse.json(
        { success: false, error: "Document not found." },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true, document });
  } catch (error) {
    console.error("Failed to fetch document:", error);
    return NextResponse.json(
      { success: false, error: "Failed to fetch document" },
      { status: 500 },
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ documentId: string }> },
) {
  try {
    const userId = await verifySession();
    if (!userId) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const { documentId } = await context.params;
    const parsedId = DocumentIdSchema.safeParse(documentId);
    if (!parsedId.success) {
      return NextResponse.json(
        { success: false, error: "Invalid documentId UUID." },
        { status: 400 },
      );
    }

    const deleted = await deleteDocumentAndAssets(userId, parsedId.data);
    if (!deleted) {
      return NextResponse.json(
        { success: false, error: "Document not found." },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true, document: deleted });
  } catch (error) {
    console.error("Failed to delete document:", error);
    return NextResponse.json(
      { success: false, error: "Failed to delete document" },
      { status: 500 },
    );
  }
}
