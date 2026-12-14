import "server-only";

import { testGmailConnection } from "../gmail/gmail.connector";
import { testGoogleSheetsConnection } from "../google-sheets/google-sheets.connector";
import { testSlackConnection } from "../slack/slack.connector";
import { testCustomRestConnection } from "../custom-rest/custom-rest.connector";
import {
  getIntegrationById,
  updateIntegrationStatus,
} from "./integration.repository";
import { resolveValidCredentials } from "./oauth.service";
import type {
  ConnectionTestResult,
  IntegrationProvider,
  IntegrationRuntimeContext,
} from "./integration.types";

const CONNECTION_TESTERS: Record<
  IntegrationProvider,
  (ctx: IntegrationRuntimeContext) => Promise<ConnectionTestResult>
> = {
  gmail: testGmailConnection,
  google_sheets: testGoogleSheetsConnection,
  slack: testSlackConnection,
  custom_rest: testCustomRestConnection,
};

export async function runIntegrationConnectionTest(
  integrationId: string,
  userId: string,
): Promise<ConnectionTestResult> {
  const integration = await getIntegrationById(integrationId, userId);

  if (!integration) {
    return {
      ok: false,
      message: "Integration not found.",
    };
  }

  try {
    const credentials = await resolveValidCredentials(integration, userId);
    const ctx: IntegrationRuntimeContext = {
      userId,
      integrationId: integration.id,
      provider: integration.provider,
      mode: integration.mode,
      config: integration.config,
      credentials,
    };

    const result = await CONNECTION_TESTERS[integration.provider](ctx);
    await updateIntegrationStatus(integration.id, userId, {
      status: result.ok ? "connected" : "error",
      lastError: result.ok ? null : result.message,
      lastSyncedAt: new Date(),
    });
    return result;
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Connection test failed.";
    await updateIntegrationStatus(integration.id, userId, {
      status: "error",
      lastError: message,
    });
    return { ok: false, message };
  }
}
