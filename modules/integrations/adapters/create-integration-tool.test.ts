import { describe, expect, it, vi, beforeEach } from "vitest";

vi.hoisted(() => {
  process.env.GEMINI_API_KEY ??= "test-gemini-key";
});

import { toolRegistry } from "@/modules/agents/registry/tool-registry";
import { registerBusinessTools } from "@/modules/agents/registry/register-business-tools";
import * as repository from "../core/integration.repository";
import * as oauthService from "../core/oauth.service";
import { gmailReadEmailsTool, gmailSendEmailTool } from "../tools/integration-tools";

describe("integration tool adapters and registration", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("registers all 7 integration tools idempotently in toolRegistry", () => {
    registerBusinessTools();
    registerBusinessTools(); // idempotent second call

    const expectedTools = [
      "gmail_read_emails",
      "gmail_send_email",
      "sheets_read_range",
      "sheets_append_row",
      "sheets_update_range",
      "slack_send_notification",
      "custom_rest_request",
    ];

    for (const name of expectedTools) {
      expect(toolRegistry.has(name)).toBe(true);
    }

    expect(gmailReadEmailsTool.metadata.requiresApproval).toBe(false);
    expect(gmailSendEmailTool.metadata.requiresApproval).toBe(true);
    expect(gmailSendEmailTool.metadata.riskLevel).toBe("high");
  });

  it("resolves active mock integration and executes gmail_read_emails", async () => {
    vi.spyOn(repository, "getActiveIntegrationForProvider").mockResolvedValue({
      id: "11111111-1111-1111-1111-111111111111",
      userId: "user-1",
      workspaceId: null,
      provider: "gmail",
      name: "Gmail (Mock)",
      mode: "mock",
      status: "connected",
      accountLabel: "Local Mock Sandbox",
      scopes: [],
      config: {},
      lastSyncedAt: null,
      lastError: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    vi.spyOn(oauthService, "resolveValidCredentials").mockResolvedValue(null);

    const result = await gmailReadEmailsTool.execute(
      { query: "invoice", maxResults: 5 },
      { userId: "user-1", conversationId: "conv-1" },
    );

    expect(result.total).toBe(1);
    expect(result.messages[0]?.subject).toContain("Invoice #1042");
  });
});
