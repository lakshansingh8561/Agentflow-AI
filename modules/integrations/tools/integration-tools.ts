import { z } from "zod";

import { createIntegrationTool } from "../adapters/create-integration-tool";
import {
  readGmailEmails,
  sendGmailEmail,
} from "../gmail/gmail.connector";
import {
  appendGoogleSheetRows,
  readGoogleSheet,
  updateGoogleSheetRange,
} from "../google-sheets/google-sheets.connector";
import { sendSlackNotification } from "../slack/slack.connector";
import { executeCustomRestRequest } from "../custom-rest/custom-rest.connector";

const OptionalIntegrationId = z
  .string()
  .uuid()
  .optional()
  .describe("Optional specific integration connection ID.");

export const gmailReadEmailsTool = createIntegrationTool({
  name: "gmail_read_emails",
  description:
    "Read and search recent emails from the connected Gmail account.",
  provider: "gmail",
  tags: ["gmail", "email", "read"],
  riskLevel: "low",
  requiredPermissions: ["integrations:gmail:read"],
  requiresApproval: false,
  inputSchema: z.object({
    integrationId: OptionalIntegrationId,
    query: z.string().optional().describe("Search query (e.g. 'invoice' or 'from:alice')."),
    maxResults: z.number().int().min(1).max(20).optional().default(5),
  }),
  outputSchema: z.object({
    messages: z.array(
      z.object({
        id: z.string(),
        threadId: z.string(),
        from: z.string(),
        to: z.string(),
        subject: z.string(),
        snippet: z.string(),
        receivedAt: z.string(),
      }),
    ),
    total: z.number().int(),
  }),
  handler: (ctx, input) => readGmailEmails(ctx, input),
});

export const gmailSendEmailTool = createIntegrationTool({
  name: "gmail_send_email",
  description:
    "Send an email via the connected Gmail account. Always requires human approval.",
  provider: "gmail",
  tags: ["gmail", "email", "write"],
  riskLevel: "high",
  requiredPermissions: ["integrations:gmail:send"],
  requiresApproval: true,
  inputSchema: z.object({
    integrationId: OptionalIntegrationId,
    to: z.string().email("Recipient must be a valid email address."),
    subject: z.string().min(1, "Subject is required.").max(255),
    body: z.string().min(1, "Email body is required."),
    cc: z.string().email().optional(),
  }),
  outputSchema: z.object({
    messageId: z.string(),
    threadId: z.string(),
    status: z.enum(["sent", "sent_mock"]),
    to: z.string(),
    subject: z.string(),
  }),
  handler: (ctx, input) => sendGmailEmail(ctx, input),
});

const SheetCellValue = z.union([z.string(), z.number(), z.boolean()]);

export const sheetsReadRangeTool = createIntegrationTool({
  name: "sheets_read_range",
  description:
    "Read cell values from a connected Google Sheets spreadsheet.",
  provider: "google_sheets",
  tags: ["google_sheets", "spreadsheet", "read"],
  riskLevel: "low",
  requiredPermissions: ["integrations:sheets:read"],
  requiresApproval: false,
  inputSchema: z.object({
    integrationId: OptionalIntegrationId,
    spreadsheetId: z.string().min(1, "spreadsheetId is required."),
    range: z.string().min(1, "A1 notation range is required (e.g. 'Leads!A1:D10')."),
  }),
  outputSchema: z.object({
    spreadsheetId: z.string(),
    range: z.string(),
    values: z.array(z.array(SheetCellValue)),
  }),
  handler: (ctx, input) => readGoogleSheet(ctx, input),
});

export const sheetsAppendRowTool = createIntegrationTool({
  name: "sheets_append_row",
  description:
    "Append new rows to a connected Google Sheets spreadsheet. Requires human approval.",
  provider: "google_sheets",
  tags: ["google_sheets", "spreadsheet", "write"],
  riskLevel: "high",
  requiredPermissions: ["integrations:sheets:write"],
  requiresApproval: true,
  inputSchema: z.object({
    integrationId: OptionalIntegrationId,
    spreadsheetId: z.string().min(1),
    range: z.string().min(1),
    values: z.array(z.array(SheetCellValue)).min(1),
  }),
  outputSchema: z.object({
    spreadsheetId: z.string(),
    updatedRange: z.string(),
    updatedRows: z.number().int(),
  }),
  handler: (ctx, input) => appendGoogleSheetRows(ctx, input),
});

export const sheetsUpdateRangeTool = createIntegrationTool({
  name: "sheets_update_range",
  description:
    "Update an existing range in a connected Google Sheets spreadsheet. Requires human approval.",
  provider: "google_sheets",
  tags: ["google_sheets", "spreadsheet", "write"],
  riskLevel: "high",
  requiredPermissions: ["integrations:sheets:write"],
  requiresApproval: true,
  inputSchema: z.object({
    integrationId: OptionalIntegrationId,
    spreadsheetId: z.string().min(1),
    range: z.string().min(1),
    values: z.array(z.array(SheetCellValue)).min(1),
  }),
  outputSchema: z.object({
    spreadsheetId: z.string(),
    updatedRange: z.string(),
    updatedRows: z.number().int(),
  }),
  handler: (ctx, input) => updateGoogleSheetRange(ctx, input),
});

export const slackSendNotificationTool = createIntegrationTool({
  name: "slack_send_notification",
  description:
    "Post a notification message to a Slack channel. Requires human approval.",
  provider: "slack",
  tags: ["slack", "notification", "write"],
  riskLevel: "high",
  requiredPermissions: ["integrations:slack:write"],
  requiresApproval: true,
  inputSchema: z.object({
    integrationId: OptionalIntegrationId,
    channel: z.string().min(1, "Slack channel is required (e.g. '#general')."),
    message: z.string().min(1, "Message text is required."),
  }),
  outputSchema: z.object({
    ok: z.boolean(),
    channel: z.string(),
    ts: z.string(),
    mode: z.enum(["mock", "live"]),
  }),
  handler: (ctx, input) => sendSlackNotification(ctx, input),
});

export const customRestRequestTool = createIntegrationTool({
  name: "custom_rest_request",
  description:
    "Send an HTTP request to a connected Custom REST API integration. Requires human approval.",
  provider: "custom_rest",
  tags: ["rest", "http", "api"],
  riskLevel: "high",
  requiredPermissions: ["integrations:custom_rest:execute"],
  requiresApproval: true,
  inputSchema: z.object({
    integrationId: OptionalIntegrationId,
    method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
    path: z.string().min(1, "Relative API path is required (e.g. '/v1/orders')."),
    query: z.record(z.string(), z.string()).optional(),
    headers: z.record(z.string(), z.string()).optional(),
    body: z.unknown().optional(),
  }),
  outputSchema: z.object({
    status: z.number().int(),
    ok: z.boolean(),
    data: z.unknown(),
  }),
  handler: (ctx, input) => executeCustomRestRequest(ctx, input),
});

export const INTEGRATION_TOOLS = [
  gmailReadEmailsTool,
  gmailSendEmailTool,
  sheetsReadRangeTool,
  sheetsAppendRowTool,
  sheetsUpdateRangeTool,
  slackSendNotificationTool,
  customRestRequestTool,
] as const;
