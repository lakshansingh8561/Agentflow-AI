import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";

import { encryptSecretPayload } from "@/lib/security/encryption";
import { verifySession } from "@/lib/security/session";
import { IntegrationError } from "@/modules/integrations/core/integration.errors";
import {
  buildGoogleAuthUrl,
  buildSlackAuthUrl,
  generateOAuthState,
  type OAuthClientOverride,
} from "@/modules/integrations/core/oauth.service";

interface RouteContext {
  params: Promise<{ provider: string }>;
}

const OAUTH_STATE_COOKIE = "agentflow_oauth_state";

const ConnectBodySchema = z.object({
  clientId: z.string().trim().min(1).optional(),
  clientSecret: z.string().trim().min(1).optional(),
});

function buildProviderAuthUrl(
  provider: string,
  state: string,
  override?: OAuthClientOverride,
): string {
  if (provider === "gmail" || provider === "google_sheets") {
    return buildGoogleAuthUrl(provider, state, override);
  }
  if (provider === "slack") {
    return buildSlackAuthUrl(state, override);
  }
  throw new IntegrationError(
    "INVALID_INTEGRATION_CONFIG",
    `OAuth is not supported for "${provider}".`,
  );
}

export async function GET(request: Request, { params }: RouteContext) {
  const userId = await verifySession();
  if (!userId) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  const { provider } = await params;

  try {
    const origin = new URL(request.url).origin;
    const callbackSegment = provider === "slack" ? "slack" : "google";
    const state = generateOAuthState();
    const authUrl = buildProviderAuthUrl(provider, state, {
      redirectUri: `${origin}/api/integrations/oauth/${callbackSegment}/callback`,
    });

    const cookieStore = await cookies();
    cookieStore.set(
      OAUTH_STATE_COOKIE,
      JSON.stringify({ state, provider, userId }),
      {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 600,
      },
    );

    return NextResponse.redirect(authUrl);
  } catch (error) {
    const message =
      error instanceof IntegrationError
        ? error.message
        : "Failed to initiate OAuth flow.";
    return NextResponse.redirect(
      new URL(
        `/integrations?error=${encodeURIComponent(message)}`,
        request.url,
      ),
    );
  }
}

export async function POST(request: Request, { params }: RouteContext) {
  const userId = await verifySession();
  if (!userId) {
    return NextResponse.json(
      { success: false, error: "Unauthorized" },
      { status: 401 },
    );
  }

  const { provider } = await params;

  try {
    const body = await request.json().catch(() => ({}));
    const parsed = ConnectBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Invalid OAuth client credentials." },
        { status: 400 },
      );
    }

    const { clientId, clientSecret } = parsed.data;
    if (Boolean(clientId) !== Boolean(clientSecret)) {
      return NextResponse.json(
        {
          success: false,
          error: "Both Client ID and Client Secret are required when using a custom OAuth app.",
        },
        { status: 400 },
      );
    }

    const override: OAuthClientOverride | undefined =
      clientId && clientSecret ? { clientId, clientSecret } : undefined;

    const state = generateOAuthState();
    const authUrl = buildProviderAuthUrl(provider, state, override);

    const encryptedOverride = override
      ? encryptSecretPayload({
          clientId: override.clientId,
          clientSecret: override.clientSecret,
        })
      : undefined;

    const cookieStore = await cookies();
    cookieStore.set(
      OAUTH_STATE_COOKIE,
      JSON.stringify({ state, provider, userId, encryptedOverride }),
      {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 600,
      },
    );

    return NextResponse.json({ success: true, authUrl });
  } catch (error) {
    const message =
      error instanceof IntegrationError
        ? error.message
        : "Failed to initiate OAuth flow.";
    return NextResponse.json(
      { success: false, error: message },
      { status: 400 },
    );
  }
}
