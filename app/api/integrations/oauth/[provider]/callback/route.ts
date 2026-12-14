import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import {
  decryptSecretPayload,
  type EncryptedPayloadRecord,
} from "@/lib/security/encryption";
import { verifySession } from "@/lib/security/session";
import { upsertIntegrationConnection } from "@/modules/integrations/core/integration.repository";
import {
  exchangeGoogleCode,
  exchangeSlackCode,
  type OAuthClientOverride,
} from "@/modules/integrations/core/oauth.service";

interface RouteContext {
  params: Promise<{ provider: string }>;
}

const OAUTH_STATE_COOKIE = "agentflow_oauth_state";

export async function GET(request: Request, { params }: RouteContext) {
  const userId = await verifySession();
  if (!userId) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  const { provider: callbackProvider } = await params;
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");

  if (oauthError) {
    return NextResponse.redirect(
      new URL(
        `/integrations?error=${encodeURIComponent(`OAuth cancelled: ${oauthError}`)}`,
        request.url,
      ),
    );
  }

  const cookieStore = await cookies();
  const rawCookie = cookieStore.get(OAUTH_STATE_COOKIE)?.value;
  cookieStore.delete(OAUTH_STATE_COOKIE);

  if (!rawCookie || !code || !state) {
    return NextResponse.redirect(
      new URL(
        `/integrations?error=${encodeURIComponent("Missing OAuth state or authorization code.")}`,
        request.url,
      ),
    );
  }

  let parsedCookie: {
    state: string;
    provider: string;
    userId: string;
    encryptedOverride?: EncryptedPayloadRecord;
  };
  try {
    parsedCookie = JSON.parse(rawCookie) as typeof parsedCookie;
  } catch {
    return NextResponse.redirect(
      new URL(
        `/integrations?error=${encodeURIComponent("Invalid OAuth state cookie.")}`,
        request.url,
      ),
    );
  }

  if (parsedCookie.state !== state || parsedCookie.userId !== userId) {
    return NextResponse.redirect(
      new URL(
        `/integrations?error=${encodeURIComponent("OAuth state verification failed.")}`,
        request.url,
      ),
    );
  }

  const origin = new URL(request.url).origin;
  const oauthOverride: OAuthClientOverride = {
    ...(parsedCookie.encryptedOverride
      ? decryptSecretPayload<OAuthClientOverride>(
          parsedCookie.encryptedOverride,
        )
      : {}),
    redirectUri: `${origin}/api/integrations/oauth/${callbackProvider === "slack" ? "slack" : "google"}/callback`,
  };

  try {
    if (
      callbackProvider === "google" ||
      callbackProvider === "gmail" ||
      callbackProvider === "google_sheets"
    ) {
      const targetProvider =
        parsedCookie.provider === "google_sheets" ? "google_sheets" : "gmail";
      const exchanged = await exchangeGoogleCode(code, oauthOverride);

      await upsertIntegrationConnection({
        userId,
        provider: targetProvider,
        name:
          targetProvider === "gmail"
            ? "Gmail (Live OAuth)"
            : "Google Sheets (Live OAuth)",
        mode: "live",
        status: "connected",
        accountLabel: exchanged.accountEmail,
        scopes: exchanged.scopes,
        credentials: exchanged.credentials,
      });

      return NextResponse.redirect(
        new URL(`/integrations?connected=${targetProvider}`, request.url),
      );
    }

    if (callbackProvider === "slack") {
      const exchanged = await exchangeSlackCode(code, oauthOverride);

      await upsertIntegrationConnection({
        userId,
        provider: "slack",
        name: "Slack (Live OAuth)",
        mode: "live",
        status: "connected",
        accountLabel: exchanged.teamName,
        scopes: exchanged.scopes,
        config: { authType: "oauth" },
        credentials: exchanged.credentials,
      });

      return NextResponse.redirect(
        new URL("/integrations?connected=slack", request.url),
      );
    }

    return NextResponse.redirect(
      new URL(
        `/integrations?error=${encodeURIComponent("Unsupported OAuth callback provider.")}`,
        request.url,
      ),
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "OAuth callback failed.";
    return NextResponse.redirect(
      new URL(
        `/integrations?error=${encodeURIComponent(message)}`,
        request.url,
      ),
    );
  }
}
