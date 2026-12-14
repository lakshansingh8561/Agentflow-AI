import { NextResponse } from "next/server";
import { z } from "zod";

import { verifySession } from "@/lib/security/session";
import {
  listIntegrations,
  upsertIntegrationConnection,
} from "@/modules/integrations/core/integration.repository";
import { INTEGRATION_PROVIDER_CATALOG } from "@/modules/integrations/core/integration.types";

const CreateIntegrationSchema = z.object({
  provider: z.enum(["gmail", "google_sheets", "slack", "custom_rest"]),
  name: z.string().min(1).max(120).optional(),
  mode: z.enum(["mock", "live"]).default("mock"),
  workspaceId: z.string().uuid().optional(),
  accountLabel: z.string().max(255).optional(),
  config: z.record(z.string(), z.unknown()).optional(),
  credentials: z
    .object({
      apiKey: z.string().optional(),
      bearerToken: z.string().optional(),
      webhookUrl: z.string().url().optional(),
      basicUsername: z.string().optional(),
      basicPassword: z.string().optional(),
      customHeaders: z.record(z.string(), z.string()).optional(),
    })
    .optional(),
});

export async function GET() {
  try {
    const userId = await verifySession();
    if (!userId) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const integrations = await listIntegrations(userId);
    return NextResponse.json({
      success: true,
      integrations,
      catalog: INTEGRATION_PROVIDER_CATALOG,
    });
  } catch (error) {
    console.error("Failed to list integrations:", error);
    return NextResponse.json(
      { success: false, error: "Failed to list integrations" },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const userId = await verifySession();
    if (!userId) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = CreateIntegrationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message ?? "Invalid input" },
        { status: 400 },
      );
    }

    const data = parsed.data;
    const descriptor = INTEGRATION_PROVIDER_CATALOG.find(
      (item) => item.provider === data.provider,
    );

    if (data.mode === "live" && data.provider === "custom_rest") {
      const baseUrl =
        typeof data.config?.baseUrl === "string" ? data.config.baseUrl : "";
      if (!baseUrl) {
        return NextResponse.json(
          { success: false, error: "baseUrl is required for live Custom REST API." },
          { status: 400 },
        );
      }
    }

    const integration = await upsertIntegrationConnection({
      userId,
      workspaceId: data.workspaceId ?? null,
      provider: data.provider,
      name:
        data.name?.trim() ||
        `${descriptor?.displayName ?? data.provider} (${data.mode === "mock" ? "Mock" : "Live"})`,
      mode: data.mode,
      status: "connected",
      accountLabel:
        data.accountLabel ??
        (data.mode === "mock" ? "Local Mock Sandbox" : null),
      scopes: data.mode === "mock" ? descriptor?.defaultScopes ?? [] : [],
      config: data.config ?? {},
      credentials: data.credentials,
    });

    return NextResponse.json(
      { success: true, integration },
      { status: 201 },
    );
  } catch (error) {
    console.error("Failed to create integration:", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "Failed to create integration",
      },
      { status: 500 },
    );
  }
}
