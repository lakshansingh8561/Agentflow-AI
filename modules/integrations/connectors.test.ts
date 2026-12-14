import { describe, expect, it } from "vitest";
import type { IntegrationRuntimeContext } from "./core/integration.types";
import {
  getMockSentEmails,
  readGmailEmails,
  sendGmailEmail,
  testGmailConnection,
} from "./gmail/gmail.connector";
import {
  appendGoogleSheetRows,
  readGoogleSheet,
  testGoogleSheetsConnection,
  updateGoogleSheetRange,
} from "./google-sheets/google-sheets.connector";
import {
  getMockSlackMessages,
  sendSlackNotification,
  testSlackConnection,
} from "./slack/slack.connector";
import {
  executeCustomRestRequest,
  testCustomRestConnection,
  validateExternalRestUrl,
} from "./custom-rest/custom-rest.connector";

function mockCtx(
  provider: IntegrationRuntimeContext["provider"],
  config: IntegrationRuntimeContext["config"] = {},
): IntegrationRuntimeContext {
  return {
    userId: "user-1",
    integrationId: "int-1",
    provider,
    mode: "mock",
    config,
    credentials: null,
  };
}

describe("mock integration connectors", () => {
  it("reads and sends emails in Gmail mock mode", async () => {
    const ctx = mockCtx("gmail");
    const testRes = await testGmailConnection(ctx);
    expect(testRes.ok).toBe(true);

    const inbox = await readGmailEmails(ctx, { query: "invoice", maxResults: 5 });
    expect(inbox.total).toBe(1);
    expect(inbox.messages[0]?.subject).toContain("Invoice #1042");

    const beforeCount = getMockSentEmails().length;
    const sent = await sendGmailEmail(ctx, {
      to: "alice@acme.example.com",
      subject: "Re: Invoice #1042",
      body: "Attached is your updated invoice.",
    });
    expect(sent.status).toBe("sent_mock");
    expect(getMockSentEmails().length).toBe(beforeCount + 1);
  });

  it("reads, appends, and updates Google Sheets in mock mode", async () => {
    const ctx = mockCtx("google_sheets");
    expect((await testGoogleSheetsConnection(ctx)).ok).toBe(true);

    const sheet = await readGoogleSheet(ctx, {
      spreadsheetId: "demo-crm",
      range: "Leads!A1:D10",
    });
    expect(sheet.values.length).toBeGreaterThanOrEqual(3);

    const appended = await appendGoogleSheetRows(ctx, {
      spreadsheetId: "custom-sheet",
      range: "Sheet1!A1:B2",
      values: [["Carol", "carol@example.com"]],
    });
    expect(appended.updatedRows).toBe(1);

    const updated = await updateGoogleSheetRange(ctx, {
      spreadsheetId: "custom-sheet",
      range: "Sheet1!A1:B2",
      values: [["Carol Updated", "carol@example.com"]],
    });
    expect(updated.updatedRows).toBe(1);

    const readBack = await readGoogleSheet(ctx, {
      spreadsheetId: "custom-sheet",
      range: "Sheet1!A1:B2",
    });
    expect(readBack.values[0]?.[0]).toBe("Carol Updated");
  });

  it("sends Slack notifications in mock mode", async () => {
    const ctx = mockCtx("slack", { defaultChannel: "#alerts" });
    expect((await testSlackConnection(ctx)).ok).toBe(true);

    const before = getMockSlackMessages().length;
    const res = await sendSlackNotification(ctx, {
      channel: "",
      message: "Workflow approval completed!",
    });
    expect(res.ok).toBe(true);
    expect(res.channel).toBe("#alerts");
    expect(getMockSlackMessages().length).toBe(before + 1);
  });

  it("executes Custom REST requests in mock mode and enforces SSRF protection", async () => {
    const ctx = mockCtx("custom_rest", {
      baseUrl: "https://api.example.com",
    });
    expect((await testCustomRestConnection(ctx)).ok).toBe(true);

    const res = await executeCustomRestRequest(ctx, {
      method: "POST",
      path: "/v1/orders",
      body: { orderId: 42 },
    });
    expect(res.ok).toBe(true);
    expect(res.status).toBe(200);

    // SSRF checks
    expect(() =>
      validateExternalRestUrl("http://169.254.169.254", "/latest/meta-data"),
    ).toThrow(/SSRF|HTTPS/i);
    expect(() =>
      validateExternalRestUrl("https://192.168.1.10", "/admin"),
    ).toThrow(/SSRF/i);
    expect(() =>
      validateExternalRestUrl("https://localhost:3000", "/api"),
    ).toThrow(/SSRF/i);
    expect(
      validateExternalRestUrl("https://api.example.com", "/v1/items").toString(),
    ).toBe("https://api.example.com/v1/items");
  });
});
