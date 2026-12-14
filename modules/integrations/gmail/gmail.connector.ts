import type {
  ConnectionTestResult,
  IntegrationRuntimeContext,
} from "../core/integration.types";
import { IntegrationError } from "../core/integration.errors";

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  from: string;
  to: string;
  subject: string;
  snippet: string;
  receivedAt: string;
}

export interface ReadEmailsInput {
  query?: string;
  maxResults?: number;
}

export interface SendEmailInput {
  to: string;
  subject: string;
  body: string;
  cc?: string;
}

export interface SendEmailResult {
  messageId: string;
  threadId: string;
  status: "sent" | "sent_mock";
  to: string;
  subject: string;
}

const MOCK_INBOX: GmailMessageSummary[] = [
  {
    id: "mock-msg-101",
    threadId: "mock-thread-101",
    from: "alice@acme.example.com",
    to: "support@agentflow.local",
    subject: "Invoice #1042 Follow-up",
    snippet:
      "Hi team, could you send over the updated PDF invoice #1042 for our Q4 renewal?",
    receivedAt: "2026-12-13T10:15:00.000Z",
  },
  {
    id: "mock-msg-102",
    threadId: "mock-thread-102",
    from: "bob@globex.example.com",
    to: "sales@agentflow.local",
    subject: "Enterprise onboarding call",
    snippet:
      "We are ready to schedule the onboarding session for 25 seats next Tuesday.",
    receivedAt: "2026-12-13T14:30:00.000Z",
  },
  {
    id: "mock-msg-103",
    threadId: "mock-thread-103",
    from: "billing@vendor.example.com",
    to: "finance@agentflow.local",
    subject: "Monthly usage statement",
    snippet:
      "Your December API usage statement is ready for review in your billing portal.",
    receivedAt: "2026-12-14T08:00:00.000Z",
  },
];

const mockSentLog: SendEmailResult[] = [];

export function getMockSentEmails(): readonly SendEmailResult[] {
  return mockSentLog;
}

export async function testGmailConnection(
  ctx: IntegrationRuntimeContext,
): Promise<ConnectionTestResult> {
  if (ctx.mode === "mock") {
    return {
      ok: true,
      message: "Gmail mock connector is ready (3 sample inbox messages).",
      accountLabel: "mock-user@agentflow.local",
    };
  }

  const accessToken = ctx.credentials?.accessToken;
  if (!accessToken) {
    throw new IntegrationError(
      "CREDENTIALS_MISSING",
      "Gmail OAuth access token is missing.",
    );
  }

  const res = await fetch(
    "https://gmail.googleapis.com/gmail/v1/users/me/profile",
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );

  if (!res.ok) {
    throw new IntegrationError(
      res.status === 429 ? "PROVIDER_RATE_LIMITED" : "PROVIDER_API_ERROR",
      `Gmail profile check failed (${res.status}).`,
      { statusCode: res.status, recoverable: res.status >= 500 || res.status === 429 },
    );
  }

  const profile = (await res.json()) as { emailAddress?: string };
  return {
    ok: true,
    message: `Connected to Gmail as ${profile.emailAddress ?? "authenticated user"}.`,
    accountLabel: profile.emailAddress,
  };
}

export async function readGmailEmails(
  ctx: IntegrationRuntimeContext,
  input: ReadEmailsInput,
): Promise<{ messages: GmailMessageSummary[]; total: number }> {
  const maxResults = Math.min(Math.max(input.maxResults ?? 5, 1), 20);

  if (ctx.mode === "mock") {
    const query = input.query?.trim().toLowerCase();
    const filtered = query
      ? MOCK_INBOX.filter(
          (m) =>
            m.subject.toLowerCase().includes(query) ||
            m.from.toLowerCase().includes(query) ||
            m.snippet.toLowerCase().includes(query),
        )
      : MOCK_INBOX;
    const messages = filtered.slice(0, maxResults);
    return { messages, total: messages.length };
  }

  const accessToken = ctx.credentials?.accessToken;
  if (!accessToken) {
    throw new IntegrationError(
      "CREDENTIALS_MISSING",
      "Gmail OAuth access token is missing.",
    );
  }

  const params = new URLSearchParams({ maxResults: String(maxResults) });
  if (input.query?.trim()) {
    params.set("q", input.query.trim());
  }

  const listRes = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${params.toString()}`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );

  if (!listRes.ok) {
    throw new IntegrationError(
      listRes.status === 429 ? "PROVIDER_RATE_LIMITED" : "PROVIDER_API_ERROR",
      `Gmail list messages failed (${listRes.status}).`,
      { statusCode: listRes.status, recoverable: listRes.status >= 500 || listRes.status === 429 },
    );
  }

  const listData = (await listRes.json()) as {
    messages?: Array<{ id: string; threadId: string }>;
  };

  const refs = listData.messages ?? [];
  const details = await Promise.all(
    refs.map(async (ref) => {
      const msgRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(ref.id)}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Date`,
        { headers: { Authorization: `Bearer ${accessToken}` } },
      );
      if (!msgRes.ok) {
        return null;
      }
      const msg = (await msgRes.json()) as {
        id: string;
        threadId: string;
        snippet?: string;
        payload?: {
          headers?: Array<{ name: string; value: string }>;
        };
      };
      const headers = msg.payload?.headers ?? [];
      const header = (name: string) =>
        headers.find((h) => h.name.toLowerCase() === name.toLowerCase())
          ?.value ?? "";

      return {
        id: msg.id,
        threadId: msg.threadId,
        from: header("From"),
        to: header("To"),
        subject: header("Subject"),
        snippet: msg.snippet ?? "",
        receivedAt: header("Date") || new Date().toISOString(),
      } satisfies GmailMessageSummary;
    }),
  );

  const messages = details.filter(
    (item): item is GmailMessageSummary => item !== null,
  );
  return { messages, total: messages.length };
}

export async function sendGmailEmail(
  ctx: IntegrationRuntimeContext,
  input: SendEmailInput,
): Promise<SendEmailResult> {
  if (ctx.mode === "mock") {
    const result: SendEmailResult = {
      messageId: `mock-sent-${Date.now()}`,
      threadId: `mock-thread-${Date.now()}`,
      status: "sent_mock",
      to: input.to,
      subject: input.subject,
    };
    mockSentLog.push(result);
    return result;
  }

  const accessToken = ctx.credentials?.accessToken;
  if (!accessToken) {
    throw new IntegrationError(
      "CREDENTIALS_MISSING",
      "Gmail OAuth access token is missing.",
    );
  }

  const lines = [
    `To: ${input.to}`,
    ...(input.cc ? [`Cc: ${input.cc}`] : []),
    `Subject: ${input.subject}`,
    "Content-Type: text/plain; charset=utf-8",
    "",
    input.body,
  ];
  const raw = Buffer.from(lines.join("\r\n"), "utf8").toString("base64url");

  const res = await fetch(
    "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ raw }),
    },
  );

  if (!res.ok) {
    throw new IntegrationError(
      res.status === 429 ? "PROVIDER_RATE_LIMITED" : "PROVIDER_API_ERROR",
      `Gmail send failed (${res.status}).`,
      { statusCode: res.status, recoverable: res.status >= 500 || res.status === 429 },
    );
  }

  const sent = (await res.json()) as { id: string; threadId: string };
  return {
    messageId: sent.id,
    threadId: sent.threadId,
    status: "sent",
    to: input.to,
    subject: input.subject,
  };
}
