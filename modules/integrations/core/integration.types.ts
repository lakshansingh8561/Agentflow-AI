export type IntegrationProvider =
  | "gmail"
  | "google_sheets"
  | "slack"
  | "custom_rest";

export type IntegrationMode = "mock" | "live";

export type IntegrationStatus =
  | "connected"
  | "disconnected"
  | "expired"
  | "error";

export type CustomRestAuthType = "none" | "bearer" | "api_key" | "basic";

export interface CustomRestConfig {
  baseUrl: string;
  authType: CustomRestAuthType;
  apiKeyHeader?: string;
  allowLocalhost?: boolean;
}

export interface SlackConfig {
  defaultChannel?: string;
  authType?: "oauth" | "webhook";
}

export interface IntegrationConfig {
  baseUrl?: string;
  authType?: string;
  apiKeyHeader?: string;
  allowLocalhost?: boolean;
  defaultChannel?: string;
  defaultSpreadsheetId?: string;
  [key: string]: unknown;
}

export interface DecryptedCredentials {
  accessToken?: string;
  refreshToken?: string;
  tokenType?: string;
  expiresAt?: string;
  oauthClientId?: string;
  oauthClientSecret?: string;
  apiKey?: string;
  bearerToken?: string;
  webhookUrl?: string;
  basicUsername?: string;
  basicPassword?: string;
  customHeaders?: Record<string, string>;
}

export interface IntegrationSummary {
  id: string;
  userId: string;
  workspaceId: string | null;
  provider: IntegrationProvider;
  name: string;
  mode: IntegrationMode;
  status: IntegrationStatus;
  accountLabel: string | null;
  scopes: string[];
  config: IntegrationConfig;
  lastSyncedAt: string | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface IntegrationRuntimeContext {
  userId: string;
  integrationId: string;
  provider: IntegrationProvider;
  mode: IntegrationMode;
  config: IntegrationConfig;
  credentials: DecryptedCredentials | null;
}

export interface ConnectionTestResult {
  ok: boolean;
  message: string;
  accountLabel?: string;
}

export interface IntegrationProviderDescriptor {
  provider: IntegrationProvider;
  displayName: string;
  description: string;
  supportsOAuth: boolean;
  supportsMock: boolean;
  defaultScopes: string[];
}

export const INTEGRATION_PROVIDER_CATALOG: IntegrationProviderDescriptor[] = [
  {
    provider: "gmail",
    displayName: "Gmail",
    description: "Read inbox threads and send emails with human approval.",
    supportsOAuth: true,
    supportsMock: true,
    defaultScopes: [
      "https://www.googleapis.com/auth/gmail.readonly",
      "https://www.googleapis.com/auth/gmail.send",
    ],
  },
  {
    provider: "google_sheets",
    displayName: "Google Sheets",
    description: "Read, append, and update spreadsheet business records.",
    supportsOAuth: true,
    supportsMock: true,
    defaultScopes: ["https://www.googleapis.com/auth/spreadsheets"],
  },
  {
    provider: "slack",
    displayName: "Slack",
    description: "Send notifications to Slack channels via Bot OAuth or Webhook.",
    supportsOAuth: true,
    supportsMock: true,
    defaultScopes: ["chat:write"],
  },
  {
    provider: "custom_rest",
    displayName: "Custom REST API",
    description: "Connect any external HTTP/REST service with encrypted API keys.",
    supportsOAuth: false,
    supportsMock: true,
    defaultScopes: [],
  },
];
