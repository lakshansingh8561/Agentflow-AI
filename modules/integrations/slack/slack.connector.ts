import type {
  ConnectionTestResult,
  IntegrationRuntimeContext,
} from "../core/integration.types";
import { IntegrationError } from "../core/integration.errors";

export interface SendSlackNotificationInput {
  channel: string;
  message: string;
}

export interface SendSlackNotificationResult {
  ok: boolean;
  channel: string;
  ts: string;
  mode: "mock" | "live";
}

const mockSlackLog: Array<SendSlackNotificationResult & { message: string }> =
  [];

export function getMockSlackMessages() {
  return mockSlackLog;
}

export async function testSlackConnection(
  ctx: IntegrationRuntimeContext,
): Promise<ConnectionTestResult> {
  if (ctx.mode === "mock") {
    return {
      ok: true,
      message: "Slack mock connector is ready (#general, #alerts).",
      accountLabel: "AgentFlow Mock Workspace",
    };
  }

  if (ctx.credentials?.webhookUrl) {
    return {
      ok: true,
      message: "Slack Incoming Webhook URL is configured.",
      accountLabel: "Incoming Webhook",
    };
  }

  const token = ctx.credentials?.accessToken;
  if (!token) {
    throw new IntegrationError(
      "CREDENTIALS_MISSING",
      "Slack Bot Token or Webhook URL is missing.",
    );
  }

  const res = await fetch("https://slack.com/api/auth.test", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  });

  const data = (await res.json()) as {
    ok?: boolean;
    team?: string;
    error?: string;
  };

  if (!res.ok || !data.ok) {
    throw new IntegrationError(
      "PROVIDER_API_ERROR",
      `Slack auth.test failed: ${data.error ?? res.status}`,
      { statusCode: res.status },
    );
  }

  return {
    ok: true,
    message: `Connected to Slack workspace "${data.team ?? "Workspace"}".`,
    accountLabel: data.team,
  };
}

export async function sendSlackNotification(
  ctx: IntegrationRuntimeContext,
  input: SendSlackNotificationInput,
): Promise<SendSlackNotificationResult> {
  const channel =
    input.channel.trim() ||
    (typeof ctx.config.defaultChannel === "string"
      ? ctx.config.defaultChannel
      : "#general");

  if (ctx.mode === "mock") {
    const entry = {
      ok: true,
      channel,
      ts: `${Date.now() / 1000}`,
      mode: "mock" as const,
      message: input.message,
    };
    mockSlackLog.push(entry);
    return {
      ok: entry.ok,
      channel: entry.channel,
      ts: entry.ts,
      mode: entry.mode,
    };
  }

  if (ctx.credentials?.webhookUrl) {
    const res = await fetch(ctx.credentials.webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: input.message, channel }),
    });

    if (!res.ok) {
      throw new IntegrationError(
        res.status === 429 ? "PROVIDER_RATE_LIMITED" : "PROVIDER_API_ERROR",
        `Slack webhook delivery failed (${res.status}).`,
        { statusCode: res.status, recoverable: res.status >= 500 || res.status === 429 },
      );
    }

    return {
      ok: true,
      channel,
      ts: `${Date.now() / 1000}`,
      mode: "live",
    };
  }

  const token = ctx.credentials?.accessToken;
  if (!token) {
    throw new IntegrationError(
      "CREDENTIALS_MISSING",
      "Slack Bot Token or Webhook URL is missing.",
    );
  }

  const res = await fetch("https://slack.com/api/chat.postMessage", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      channel,
      text: input.message,
    }),
  });

  const data = (await res.json()) as {
    ok?: boolean;
    channel?: string;
    ts?: string;
    error?: string;
  };

  if (!res.ok || !data.ok) {
    throw new IntegrationError(
      res.status === 429 ? "PROVIDER_RATE_LIMITED" : "PROVIDER_API_ERROR",
      `Slack chat.postMessage failed: ${data.error ?? res.status}`,
      { statusCode: res.status, recoverable: res.status >= 500 || res.status === 429 },
    );
  }

  return {
    ok: true,
    channel: data.channel ?? channel,
    ts: data.ts ?? `${Date.now() / 1000}`,
    mode: "live",
  };
}
