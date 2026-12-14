import { NextRequest, NextResponse } from "next/server";

import { verifySession } from "@/lib/security/session";
import { listWorkspaceDocuments } from "@/modules/knowledge-base/repositories/document.repository";
import { DocumentListQuerySchema } from "@/modules/knowledge-base/schemas/document.schema";
import { uploadAndProcessDocument } from "@/modules/knowledge-base/services/document-upload.service";

export async function GET(request: NextRequest) {
  try {
    const userId = await verifySession();
    if (!userId) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const { searchParams } = request.nextUrl;
    const parsed = DocumentListQuerySchema.safeParse({
      workspaceId: searchParams.get("workspaceId"),
      status: searchParams.get("status") ?? undefined,
      limit: searchParams.get("limit")
        ? Number(searchParams.get("limit"))
        : undefined,
      offset: searchParams.get("offset")
        ? Number(searchParams.get("offset"))
        : undefined,
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message ?? "Invalid query parameters",
        },
        { status: 400 },
      );
    }

    const documents = await listWorkspaceDocuments({
      userId,
      workspaceId: parsed.data.workspaceId,
      status: parsed.data.status,
      limit: parsed.data.limit,
      offset: parsed.data.offset,
    });

    return NextResponse.json({
      success: true,
      documents,
    });
  } catch (error) {
    console.error("Failed to list knowledge-base documents:", error);
    return NextResponse.json(
      { success: false, error: "Failed to list documents" },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const userId = await verifySession();
    if (!userId) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const formData = await request.formData().catch(() => null);
    if (!formData) {
      return NextResponse.json(
        { success: false, error: "Multipart form-data payload is required." },
        { status: 400 },
      );
    }

    const workspaceId = formData.get("workspaceId");
    const file = formData.get("file");

    if (typeof workspaceId !== "string" || !workspaceId.trim()) {
      return NextResponse.json(
        { success: false, error: "workspaceId is required." },
        { status: 400 },
      );
    }

    if (!(file instanceof File)) {
      return NextResponse.json(
        { success: false, error: "file is required." },
        { status: 400 },
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const document = await uploadAndProcessDocument({
      userId,
      workspaceId: workspaceId.trim(),
      fileName: file.name,
      declaredMimeType: file.type || undefined,
      buffer,
    });

    return NextResponse.json(
      {
        success: true,
        document,
      },
      { status: 201 },
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to upload document";
    const status =
      message.includes("not a member") || message.includes("not authorized")
        ? 403
        : message.includes("Unsupported") ||
            message.includes("exceed") ||
            message.includes("empty") ||
            message.includes("UUID")
          ? 400
          : 500;

    console.error("Failed to upload knowledge-base document:", error);
    return NextResponse.json({ success: false, error: message }, { status });
  }
}
