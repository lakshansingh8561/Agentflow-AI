import { isIP } from "node:net";
import type {
  ConnectionTestResult,
  IntegrationRuntimeContext,
} from "../core/integration.types";
import { IntegrationError } from "../core/integration.errors";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface CustomRestRequestInput {
  method: HttpMethod;
  path: string;
  query?: Record<string, string>;
  headers?: Record<string, string>;
  body?: unknown;
}

export interface CustomRestResponse {
  status: number;
  ok: boolean;
  data: unknown;
}

function isPrivateOrBlockedHost(hostname: string, allowLocalhost: boolean): boolean {
  const lower = hostname.toLowerCase();

  if (
    lower === "localhost" ||
    lower === "127.0.0.1" ||
    lower === "::1" ||
    lower === "0.0.0.0"
  ) {
    return !allowLocalhost;
  }

  if (lower.endsWith(".local") || lower.endsWith(".internal")) {
    return true;
  }

  const ipVersion = isIP(lower);
  if (ipVersion === 4) {
    const parts = lower.split(".").map(Number);
    const [a, b] = parts;
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return true;
    }
  }

  if (ipVersion === 6) {
    if (lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80")) {
      return true;
    }
  }

  return false;
}

export function validateExternalRestUrl(
  baseUrl: string,
  path: string,
  allowLocalhost = false,
): URL {
  let base: URL;
  try {
    base = new URL(baseUrl);
  } catch {
    throw new IntegrationError(
      "INVALID_INTEGRATION_CONFIG",
      "Custom REST baseUrl is not a valid URL.",
    );
  }

  if (base.protocol !== "https:" && !(allowLocalhost && base.protocol === "http:")) {
    throw new IntegrationError(
      "SSRF_BLOCKED",
      "Custom REST baseUrl must use HTTPS.",
    );
  }

  if (isPrivateOrBlockedHost(base.hostname, allowLocalhost)) {
    throw new IntegrationError(
      "SSRF_BLOCKED",
      `Host "${base.hostname}" is blocked by SSRF protection.`,
    );
  }

  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const target = new URL(normalizedPath, base);

  if (target.origin !== base.origin) {
    throw new IntegrationError(
      "SSRF_BLOCKED",
      "Request path cannot redirect to a different origin.",
    );
  }

  return target;
}

function buildAuthHeaders(ctx: IntegrationRuntimeContext): Record<string, string> {
  const headers: Record<string, string> = {};
  const authType =
    typeof ctx.config.authType === "string" ? ctx.config.authType : "none";
  const creds = ctx.credentials;

  if (!creds) {
    return headers;
  }

  if (creds.customHeaders) {
    Object.assign(headers, creds.customHeaders);
  }

  if (authType === "bearer" && (creds.bearerToken || creds.accessToken)) {
    headers.Authorization = `Bearer ${creds.bearerToken ?? creds.accessToken}`;
  } else if (authType === "api_key" && creds.apiKey) {
    const headerName =
      typeof ctx.config.apiKeyHeader === "string" &&
      ctx.config.apiKeyHeader.trim().length > 0
        ? ctx.config.apiKeyHeader.trim()
        : "X-API-Key";
    headers[headerName] = creds.apiKey;
  } else if (
    authType === "basic" &&
    creds.basicUsername !== undefined &&
    creds.basicPassword !== undefined
  ) {
    const encoded = Buffer.from(
      `${creds.basicUsername}:${creds.basicPassword}`,
      "utf8",
    ).toString("base64");
    headers.Authorization = `Basic ${encoded}`;
  }

  return headers;
}

export async function testCustomRestConnection(
  ctx: IntegrationRuntimeContext,
): Promise<ConnectionTestResult> {
  const baseUrl =
    typeof ctx.config.baseUrl === "string"
      ? ctx.config.baseUrl
      : "https://mock.api.local";

  if (ctx.mode === "mock") {
    return {
      ok: true,
      message: `Custom REST mock connector ready for ${baseUrl}.`,
      accountLabel: baseUrl,
    };
  }

  const target = validateExternalRestUrl(
    baseUrl,
    "/",
    Boolean(ctx.config.allowLocalhost),
  );
  const res = await fetch(target, {
    method: "GET",
    headers: buildAuthHeaders(ctx),
  });

  if (res.status >= 500) {
    throw new IntegrationError(
      "PROVIDER_API_ERROR",
      `Custom REST endpoint returned ${res.status}.`,
      { statusCode: res.status, recoverable: true },
    );
  }

  return {
    ok: true,
    message: `Endpoint reachable (HTTP ${res.status}).`,
    accountLabel: baseUrl,
  };
}

export async function executeCustomRestRequest(
  ctx: IntegrationRuntimeContext,
  input: CustomRestRequestInput,
): Promise<CustomRestResponse> {
  if (ctx.mode === "mock") {
    return {
      status: 200,
      ok: true,
      data: {
        mock: true,
        method: input.method,
        path: input.path,
        query: input.query ?? {},
        echoBody: input.body ?? null,
        timestamp: new Date().toISOString(),
      },
    };
  }

  const baseUrl =
    typeof ctx.config.baseUrl === "string" ? ctx.config.baseUrl : "";
  if (!baseUrl) {
    throw new IntegrationError(
      "INVALID_INTEGRATION_CONFIG",
      "Custom REST integration is missing baseUrl.",
    );
  }

  const target = validateExternalRestUrl(
    baseUrl,
    input.path,
    Boolean(ctx.config.allowLocalhost),
  );

  if (input.query) {
    for (const [key, value] of Object.entries(input.query)) {
      target.searchParams.set(key, value);
    }
  }

  const headers: Record<string, string> = {
    ...buildAuthHeaders(ctx),
    ...(input.headers ?? {}),
  };

  let body: string | undefined;
  if (input.body !== undefined && input.method !== "GET") {
    headers["Content-Type"] = headers["Content-Type"] ?? "application/json";
    body =
      typeof input.body === "string" ? input.body : JSON.stringify(input.body);
  }

  const res = await fetch(target, {
    method: input.method,
    headers,
    body,
  });

  const text = await res.text();
  let data: unknown = text;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    // Keep plain text payload
  }

  if (!res.ok) {
    throw new IntegrationError(
      res.status === 429 ? "PROVIDER_RATE_LIMITED" : "PROVIDER_API_ERROR",
      `Custom REST ${input.method} ${input.path} failed (${res.status}).`,
      { statusCode: res.status, recoverable: res.status >= 500 || res.status === 429 },
    );
  }

  return {
    status: res.status,
    ok: true,
    data,
  };
}
