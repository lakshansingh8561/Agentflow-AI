import type {
  ConnectionTestResult,
  IntegrationRuntimeContext,
} from "../core/integration.types";
import { IntegrationError } from "../core/integration.errors";

export interface ReadSheetInput {
  spreadsheetId: string;
  range: string;
}

export interface WriteSheetInput {
  spreadsheetId: string;
  range: string;
  values: Array<Array<string | number | boolean>>;
}

const mockSheetsStore = new Map<string, Array<Array<string | number | boolean>>>([
  [
    "demo-crm:Leads!A1:D10",
    [
      ["Name", "Email", "Company", "Status"],
      ["Alice Johnson", "alice@acme.example.com", "Acme Corp", "Qualified"],
      ["Bob Smith", "bob@globex.example.com", "Globex Inc", "Onboarding"],
    ],
  ],
  [
    "default:Sheet1!A1:D10",
    [
      ["OrderId", "Customer", "Amount", "Status"],
      ["ORD-1041", "Acme Corp", 2400, "Paid"],
      ["ORD-1042", "Globex Inc", 4800, "Pending"],
    ],
  ],
]);

function getMockKey(spreadsheetId: string, range: string): string {
  return `${spreadsheetId}:${range}`;
}

export async function testGoogleSheetsConnection(
  ctx: IntegrationRuntimeContext,
): Promise<ConnectionTestResult> {
  if (ctx.mode === "mock") {
    return {
      ok: true,
      message:
        "Google Sheets mock connector is ready (demo-crm & default sheets seeded).",
      accountLabel: "mock-sheets@agentflow.local",
    };
  }

  const accessToken = ctx.credentials?.accessToken;
  if (!accessToken) {
    throw new IntegrationError(
      "CREDENTIALS_MISSING",
      "Google Sheets OAuth access token is missing.",
    );
  }

  const res = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    throw new IntegrationError(
      "PROVIDER_API_ERROR",
      `Google Sheets token verification failed (${res.status}).`,
      { statusCode: res.status },
    );
  }

  const userInfo = (await res.json()) as { email?: string };
  return {
    ok: true,
    message: `Connected to Google Sheets as ${userInfo.email ?? "authenticated user"}.`,
    accountLabel: userInfo.email,
  };
}

export async function readGoogleSheet(
  ctx: IntegrationRuntimeContext,
  input: ReadSheetInput,
): Promise<{
  spreadsheetId: string;
  range: string;
  values: Array<Array<string | number | boolean>>;
}> {
  if (ctx.mode === "mock") {
    const key = getMockKey(input.spreadsheetId, input.range);
    const values =
      mockSheetsStore.get(key) ??
      mockSheetsStore.get("demo-crm:Leads!A1:D10") ??
      [];
    return {
      spreadsheetId: input.spreadsheetId,
      range: input.range,
      values: values.map((row) => [...row]),
    };
  }

  const accessToken = ctx.credentials?.accessToken;
  if (!accessToken) {
    throw new IntegrationError(
      "CREDENTIALS_MISSING",
      "Google Sheets OAuth access token is missing.",
    );
  }

  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(input.spreadsheetId)}/values/${encodeURIComponent(input.range)}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    throw new IntegrationError(
      res.status === 429 ? "PROVIDER_RATE_LIMITED" : "PROVIDER_API_ERROR",
      `Google Sheets read failed (${res.status}).`,
      { statusCode: res.status, recoverable: res.status >= 500 || res.status === 429 },
    );
  }

  const data = (await res.json()) as {
    range?: string;
    values?: Array<Array<string | number | boolean>>;
  };
  return {
    spreadsheetId: input.spreadsheetId,
    range: data.range ?? input.range,
    values: data.values ?? [],
  };
}

export async function appendGoogleSheetRows(
  ctx: IntegrationRuntimeContext,
  input: WriteSheetInput,
): Promise<{
  spreadsheetId: string;
  updatedRange: string;
  updatedRows: number;
}> {
  if (ctx.mode === "mock") {
    const key = getMockKey(input.spreadsheetId, input.range);
    const existing = mockSheetsStore.get(key) ?? [];
    mockSheetsStore.set(key, [...existing, ...input.values]);
    return {
      spreadsheetId: input.spreadsheetId,
      updatedRange: input.range,
      updatedRows: input.values.length,
    };
  }

  const accessToken = ctx.credentials?.accessToken;
  if (!accessToken) {
    throw new IntegrationError(
      "CREDENTIALS_MISSING",
      "Google Sheets OAuth access token is missing.",
    );
  }

  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(input.spreadsheetId)}/values/${encodeURIComponent(input.range)}:append?valueInputOption=USER_ENTERED`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ values: input.values }),
  });

  if (!res.ok) {
    throw new IntegrationError(
      res.status === 429 ? "PROVIDER_RATE_LIMITED" : "PROVIDER_API_ERROR",
      `Google Sheets append failed (${res.status}).`,
      { statusCode: res.status, recoverable: res.status >= 500 || res.status === 429 },
    );
  }

  const data = (await res.json()) as {
    updates?: { updatedRange?: string; updatedRows?: number };
  };
  return {
    spreadsheetId: input.spreadsheetId,
    updatedRange: data.updates?.updatedRange ?? input.range,
    updatedRows: data.updates?.updatedRows ?? input.values.length,
  };
}

export async function updateGoogleSheetRange(
  ctx: IntegrationRuntimeContext,
  input: WriteSheetInput,
): Promise<{
  spreadsheetId: string;
  updatedRange: string;
  updatedRows: number;
}> {
  if (ctx.mode === "mock") {
    const key = getMockKey(input.spreadsheetId, input.range);
    mockSheetsStore.set(key, input.values.map((row) => [...row]));
    return {
      spreadsheetId: input.spreadsheetId,
      updatedRange: input.range,
      updatedRows: input.values.length,
    };
  }

  const accessToken = ctx.credentials?.accessToken;
  if (!accessToken) {
    throw new IntegrationError(
      "CREDENTIALS_MISSING",
      "Google Sheets OAuth access token is missing.",
    );
  }

  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(input.spreadsheetId)}/values/${encodeURIComponent(input.range)}?valueInputOption=USER_ENTERED`;
  const res = await fetch(url, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ values: input.values }),
  });

  if (!res.ok) {
    throw new IntegrationError(
      res.status === 429 ? "PROVIDER_RATE_LIMITED" : "PROVIDER_API_ERROR",
      `Google Sheets update failed (${res.status}).`,
      { statusCode: res.status, recoverable: res.status >= 500 || res.status === 429 },
    );
  }

  const data = (await res.json()) as {
    updatedRange?: string;
    updatedRows?: number;
  };
  return {
    spreadsheetId: input.spreadsheetId,
    updatedRange: data.updatedRange ?? input.range,
    updatedRows: data.updatedRows ?? input.values.length,
  };
}
