import "server-only";

import { randomBytes } from "node:crypto";
import { IntegrationError } from "./integration.errors";
import {
  getDecryptedCredentials,
  saveEncryptedCredentials,
  updateIntegrationStatus,
} from "./integration.repository";
import type {
  DecryptedCredentials,
  IntegrationProvider,
  IntegrationSummary,
} from "./integration.types";

const TOKEN_REFRESH_BUFFER_MS = 2 * 60 * 1000;

export const GOOGLE_OAUTH_SCOPES: Record<"gmail" | "google_sheets", string[]> =
  {
    gmail: [
      "https://www.googleapis.com/auth/gmail.readonly",
      "https://www.googleapis.com/auth/gmail.send",
      "https://www.googleapis.com/auth/userinfo.email",
    ],
    google_sheets: [
      "https://www.googleapis.com/auth/spreadsheets",
      "https://www.googleapis.com/auth/userinfo.email",
    ],
  };

export const SLACK_OAUTH_SCOPES = ["chat:write"];

export interface OAuthClientOverride {
  clientId?: string;
  clientSecret?: string;
  redirectUri?: string;
}

export function generateOAuthState(): string {
  return randomBytes(24).toString("hex");
}

function getGoogleOAuthConfig(override?: OAuthClientOverride) {
  const clientId =
    override?.clientId?.trim() || process.env.GOOGLE_OAUTH_CLIENT_ID?.trim();
  const clientSecret =
    override?.clientSecret?.trim() ||
    process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim();
  const vercelFallback = process.env.VERCEL_URL
    ? `https://${process.env.VERCEL_URL}/api/integrations/oauth/google/callback`
    : undefined;
  const redirectUri =
    process.env.GOOGLE_OAUTH_REDIRECT_URI?.trim() ||
    override?.redirectUri?.trim() ||
    vercelFallback ||
    "http://localhost:3000/api/integrations/oauth/google/callback";

  if (!clientId || !clientSecret) {
    throw new IntegrationError(
      "OAUTH_NOT_CONFIGURED",
      "Google OAuth credentials are not configured. Enter your own Client ID/Secret or configure GOOGLE_OAUTH_CLIENT_ID in .env.",
    );
  }

  return { clientId, clientSecret, redirectUri };
}

function getSlackOAuthConfig(override?: OAuthClientOverride) {
  const clientId =
    override?.clientId?.trim() || process.env.SLACK_CLIENT_ID?.trim();
  const clientSecret =
    override?.clientSecret?.trim() || process.env.SLACK_CLIENT_SECRET?.trim();
  const vercelFallback = process.env.VERCEL_URL
    ? `https://${process.env.VERCEL_URL}/api/integrations/oauth/slack/callback`
    : undefined;
  const redirectUri =
    process.env.SLACK_REDIRECT_URI?.trim() ||
    override?.redirectUri?.trim() ||
    vercelFallback ||
    "http://localhost:3000/api/integrations/oauth/slack/callback";

  if (!clientId || !clientSecret) {
    throw new IntegrationError(
      "OAUTH_NOT_CONFIGURED",
      "Slack OAuth credentials are not configured. Enter your own Client ID/Secret or configure SLACK_CLIENT_ID in .env.",
    );
  }

  return { clientId, clientSecret, redirectUri };
}

export function buildGoogleAuthUrl(
  provider: "gmail" | "google_sheets",
  state: string,
  override?: OAuthClientOverride,
): string {
  const { clientId, redirectUri } = getGoogleOAuthConfig(override);
  const scopes = GOOGLE_OAUTH_SCOPES[provider].join(" ");

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: scopes,
    access_type: "offline",
    prompt: "consent",
    state,
  });

  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export function buildSlackAuthUrl(
  state: string,
  override?: OAuthClientOverride,
): string {
  const { clientId, redirectUri } = getSlackOAuthConfig(override);

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: SLACK_OAUTH_SCOPES.join(","),
    state,
  });

  return `https://slack.com/oauth/v2/authorize?${params.toString()}`;
}

export async function exchangeGoogleCode(
  code: string,
  override?: OAuthClientOverride,
): Promise<{
  credentials: DecryptedCredentials;
  accountEmail: string | null;
  scopes: string[];
}> {
  const { clientId, clientSecret, redirectUri } =
    getGoogleOAuthConfig(override);

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });

  const payload = (await response.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    token_type?: string;
    scope?: string;
    error_description?: string;
  };

  if (!response.ok || !payload.access_token) {
    throw new IntegrationError(
      "OAUTH_REFRESH_FAILED",
      payload.error_description ?? "Failed to exchange Google OAuth code.",
      { statusCode: response.status },
    );
  }

  const expiresAt = payload.expires_in
    ? new Date(Date.now() + payload.expires_in * 1000).toISOString()
    : undefined;

  let accountEmail: string | null = null;
  try {
    const userInfoRes = await fetch(
      "https://www.googleapis.com/oauth2/v2/userinfo",
      {
        headers: { Authorization: `Bearer ${payload.access_token}` },
      },
    );
    if (userInfoRes.ok) {
      const userInfo = (await userInfoRes.json()) as { email?: string };
      accountEmail = userInfo.email ?? null;
    }
  } catch {
    // Non-fatal: email label is optional
  }

  return {
    credentials: {
      accessToken: payload.access_token,
      refreshToken: payload.refresh_token,
      tokenType: payload.token_type ?? "Bearer",
      expiresAt,
      ...(override
        ? {
            oauthClientId: override.clientId,
            oauthClientSecret: override.clientSecret,
          }
        : {}),
    },
    accountEmail,
    scopes: payload.scope ? payload.scope.split(" ") : [],
  };
}

export async function refreshGoogleAccessToken(
  refreshToken: string,
  override?: OAuthClientOverride,
): Promise<DecryptedCredentials> {
  const { clientId, clientSecret } = getGoogleOAuthConfig(override);

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });

  const payload = (await response.json()) as {
    access_token?: string;
    expires_in?: number;
    token_type?: string;
    error_description?: string;
  };

  if (!response.ok || !payload.access_token) {
    throw new IntegrationError(
      "OAUTH_REFRESH_FAILED",
      payload.error_description ?? "Failed to refresh Google access token.",
      { statusCode: response.status },
    );
  }

  return {
    accessToken: payload.access_token,
    refreshToken,
    tokenType: payload.token_type ?? "Bearer",
    expiresAt: payload.expires_in
      ? new Date(Date.now() + payload.expires_in * 1000).toISOString()
      : undefined,
    ...(override
      ? {
          oauthClientId: override.clientId,
          oauthClientSecret: override.clientSecret,
        }
      : {}),
  };
}

export async function exchangeSlackCode(
  code: string,
  override?: OAuthClientOverride,
): Promise<{
  credentials: DecryptedCredentials;
  teamName: string | null;
  scopes: string[];
}> {
  const { clientId, clientSecret, redirectUri } =
    getSlackOAuthConfig(override);

  const response = await fetch("https://slack.com/api/oauth.v2.access", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
    }),
  });

  const payload = (await response.json()) as {
    ok?: boolean;
    error?: string;
    access_token?: string;
    scope?: string;
    team?: { name?: string };
  };

  if (!response.ok || !payload.ok || !payload.access_token) {
    throw new IntegrationError(
      "OAUTH_REFRESH_FAILED",
      payload.error ?? "Failed to exchange Slack OAuth code.",
      { statusCode: response.status },
    );
  }

  return {
    credentials: {
      accessToken: payload.access_token,
      tokenType: "Bearer",
      ...(override
        ? {
            oauthClientId: override.clientId,
            oauthClientSecret: override.clientSecret,
          }
        : {}),
    },
    teamName: payload.team?.name ?? null,
    scopes: payload.scope ? payload.scope.split(",") : [],
  };
}

function isGoogleProvider(provider: IntegrationProvider): boolean {
  return provider === "gmail" || provider === "google_sheets";
}

/**
 * Loads decrypted credentials for a live integration and automatically
 * refreshes expired Google OAuth access tokens when a refresh token exists.
 */
export async function resolveValidCredentials(
  integration: IntegrationSummary,
  userId: string,
): Promise<DecryptedCredentials | null> {
  if (integration.mode === "mock") {
    return null;
  }

  const credentials = await getDecryptedCredentials(integration.id, userId);

  if (!credentials) {
    throw new IntegrationError(
      "CREDENTIALS_MISSING",
      `No credentials found for ${integration.name}. Please reconnect.`,
    );
  }

  if (
    isGoogleProvider(integration.provider) &&
    credentials.expiresAt &&
    Date.parse(credentials.expiresAt) - Date.now() <= TOKEN_REFRESH_BUFFER_MS
  ) {
    if (!credentials.refreshToken) {
      await updateIntegrationStatus(integration.id, userId, {
        status: "expired",
        lastError: "OAuth token expired and no refresh token is available.",
      });
      throw new IntegrationError(
        "CREDENTIALS_EXPIRED",
        `Credentials for ${integration.name} have expired. Please reconnect.`,
      );
    }

    try {
      const override =
        credentials.oauthClientId && credentials.oauthClientSecret
          ? {
              clientId: credentials.oauthClientId,
              clientSecret: credentials.oauthClientSecret,
            }
          : undefined;
      const refreshed = await refreshGoogleAccessToken(
        credentials.refreshToken,
        override,
      );
      await saveEncryptedCredentials(integration.id, userId, refreshed);
      await updateIntegrationStatus(integration.id, userId, {
        status: "connected",
        lastError: null,
        lastSyncedAt: new Date(),
      });
      return refreshed;
    } catch (error) {
      await updateIntegrationStatus(integration.id, userId, {
        status: "expired",
        lastError:
          error instanceof Error ? error.message : "OAuth refresh failed.",
      });
      throw error;
    }
  }

  return credentials;
}
