"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Mail,
  MessageSquare,
  Plug,
  RefreshCw,
  Sheet,
  Trash2,
  Webhook,
  XCircle,
} from "lucide-react";

import type {
  IntegrationProvider,
  IntegrationProviderDescriptor,
  IntegrationSummary,
} from "@/modules/integrations/core/integration.types";

const PROVIDER_ICONS: Record<IntegrationProvider, typeof Mail> = {
  gmail: Mail,
  google_sheets: Sheet,
  slack: MessageSquare,
  custom_rest: Webhook,
};

function StatusBadge({ integration }: { integration: IntegrationSummary }) {
  if (integration.status === "connected") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
        <CheckCircle2 className="h-3.5 w-3.5" />
        Connected ({integration.mode === "mock" ? "Mock" : "Live"})
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">
      <XCircle className="h-3.5 w-3.5" />
      {integration.status}
    </span>
  );
}

export function IntegrationsDashboard({
  initialQueryError,
  initialConnectedProvider,
}: {
  initialQueryError?: string;
  initialConnectedProvider?: string;
}) {
  const [integrations, setIntegrations] = useState<IntegrationSummary[]>([]);
  const [catalog, setCatalog] = useState<IntegrationProviderDescriptor[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(
    initialQueryError
      ? { type: "error", text: initialQueryError }
      : initialConnectedProvider
        ? {
            type: "success",
            text: `Successfully connected ${initialConnectedProvider} via OAuth 2.0.`,
          }
        : null,
  );

  // Custom REST API modal state
  const [showRestForm, setShowRestForm] = useState(false);
  const [restName, setRestName] = useState("External Business API");
  const [restBaseUrl, setRestBaseUrl] = useState("https://jsonplaceholder.typicode.com");
  const [restAuthType, setRestAuthType] = useState<"none" | "bearer" | "api_key">("none");
  const [restApiKeyHeader, setRestApiKeyHeader] = useState("X-API-Key");
  const [restSecret, setRestSecret] = useState("");

  // Slack Webhook modal state
  const [showSlackWebhook, setShowSlackWebhook] = useState(false);
  const [slackWebhookUrl, setSlackWebhookUrl] = useState("");
  const [slackChannel, setSlackChannel] = useState("#general");

  const fetchIntegrations = useCallback(async () => {
    const res = await fetch("/api/integrations");
    const data = (await res.json()) as {
      success: boolean;
      integrations?: IntegrationSummary[];
      catalog?: IntegrationProviderDescriptor[];
      error?: string;
    };
    if (data.success) {
      setIntegrations(data.integrations ?? []);
      setCatalog(data.catalog ?? []);
    } else {
      setBanner({
        type: "error",
        text: data.error ?? "Failed to load integrations.",
      });
    }
  }, []);

  const loadIntegrations = useCallback(async () => {
    setLoading(true);
    try {
      await fetchIntegrations();
    } catch {
      setBanner({ type: "error", text: "Failed to load integrations." });
    } finally {
      setLoading(false);
    }
  }, [fetchIntegrations]);

  useEffect(() => {
    let active = true;
    fetch("/api/integrations")
      .then((res) =>
        res.json() as Promise<{
          success: boolean;
          integrations?: IntegrationSummary[];
          catalog?: IntegrationProviderDescriptor[];
          error?: string;
        }>,
      )
      .then((data) => {
        if (!active) return;
        if (data.success) {
          setIntegrations(data.integrations ?? []);
          setCatalog(data.catalog ?? []);
        } else {
          setBanner({
            type: "error",
            text: data.error ?? "Failed to load integrations.",
          });
        }
      })
      .catch(() => {
        if (active) {
          setBanner({ type: "error", text: "Failed to load integrations." });
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleConnectMock(provider: IntegrationProvider) {
    setBusyId(`mock:${provider}`);
    setBanner(null);
    try {
      const res = await fetch("/api/integrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          mode: "mock",
          config:
            provider === "custom_rest"
              ? { baseUrl: "https://mock.api.local", authType: "none" }
              : provider === "slack"
                ? { defaultChannel: "#general" }
                : {},
        }),
      });
      const data = (await res.json()) as { success: boolean; error?: string };
      if (!data.success) {
        setBanner({ type: "error", text: data.error ?? "Connection failed." });
      } else {
        setBanner({
          type: "success",
          text: `Connected ${provider} in Mock Mode.`,
        });
        await loadIntegrations();
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleTestConnection(integrationId: string) {
    setBusyId(`test:${integrationId}`);
    setBanner(null);
    try {
      const res = await fetch(`/api/integrations/${integrationId}/test`, {
        method: "POST",
      });
      const data = (await res.json()) as {
        success: boolean;
        result?: { ok: boolean; message: string };
        error?: string;
      };
      setBanner({
        type: data.success ? "success" : "error",
        text: data.result?.message ?? data.error ?? "Connection test completed.",
      });
      await loadIntegrations();
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(integrationId: string) {
    setBusyId(`del:${integrationId}`);
    setBanner(null);
    try {
      const res = await fetch(`/api/integrations/${integrationId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setBanner({ type: "success", text: "Integration disconnected." });
        await loadIntegrations();
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateLiveRest(e: React.FormEvent) {
    e.preventDefault();
    setBusyId("live:custom_rest");
    setBanner(null);
    try {
      const res = await fetch("/api/integrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "custom_rest",
          name: restName,
          mode: "live",
          accountLabel: restBaseUrl,
          config: {
            baseUrl: restBaseUrl,
            authType: restAuthType,
            apiKeyHeader: restApiKeyHeader,
          },
          credentials:
            restAuthType === "bearer" && restSecret
              ? { bearerToken: restSecret }
              : restAuthType === "api_key" && restSecret
                ? { apiKey: restSecret }
                : undefined,
        }),
      });
      const data = (await res.json()) as { success: boolean; error?: string };
      if (!data.success) {
        setBanner({ type: "error", text: data.error ?? "Failed to save REST API." });
      } else {
        setShowRestForm(false);
        setRestSecret("");
        setBanner({ type: "success", text: "Custom REST API connected." });
        await loadIntegrations();
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateSlackWebhook(e: React.FormEvent) {
    e.preventDefault();
    setBusyId("webhook:slack");
    setBanner(null);
    try {
      const res = await fetch("/api/integrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "slack",
          name: "Slack (Incoming Webhook)",
          mode: "live",
          accountLabel: slackChannel,
          config: { authType: "webhook", defaultChannel: slackChannel },
          credentials: { webhookUrl: slackWebhookUrl },
        }),
      });
      const data = (await res.json()) as { success: boolean; error?: string };
      if (!data.success) {
        setBanner({ type: "error", text: data.error ?? "Failed to save Slack webhook." });
      } else {
        setShowSlackWebhook(false);
        setSlackWebhookUrl("");
        setBanner({ type: "success", text: "Slack Webhook connected." });
        await loadIntegrations();
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">
            Integrations
          </h1>
          <p className="mt-1 text-sm text-gray-600">
            Connect external business services in Mock Mode for local testing or
            Live Mode with encrypted OAuth 2.0 and API credentials.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadIntegrations()}
          className="inline-flex items-center gap-2 rounded-lg border bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          <RefreshCw className="h-4 w-4" />
          Refresh
        </button>
      </div>

      {banner && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm ${
            banner.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* Provider Catalog */}
      <div className="grid gap-4 md:grid-cols-2">
        {catalog.map((item) => {
          const Icon = PROVIDER_ICONS[item.provider];
          const connected = integrations.filter(
            (i) => i.provider === item.provider,
          );

          return (
            <div
              key={item.provider}
              className="flex flex-col justify-between rounded-xl border bg-white p-5 shadow-xs"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="rounded-lg bg-gray-100 p-2.5 text-gray-700">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="font-semibold text-gray-900">
                        {item.displayName}
                      </h2>
                      <p className="text-xs text-gray-500">
                        {item.supportsOAuth ? "OAuth 2.0 + Mock" : "API Key / Bearer + Mock"}
                      </p>
                    </div>
                  </div>
                </div>
                <p className="mt-3 text-sm text-gray-600">{item.description}</p>
              </div>

              <div className="mt-4 flex flex-wrap gap-2 border-t pt-4">
                <button
                  type="button"
                  disabled={busyId === `mock:${item.provider}`}
                  onClick={() => void handleConnectMock(item.provider)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-800 disabled:opacity-50"
                >
                  <Plug className="h-3.5 w-3.5" />
                  {busyId === `mock:${item.provider}`
                    ? "Connecting..."
                    : "Connect (Mock Mode)"}
                </button>

                {item.supportsOAuth && (
                  <a
                    href={`/api/integrations/oauth/${item.provider}/connect`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Connect Live (OAuth)
                  </a>
                )}

                {item.provider === "slack" && (
                  <button
                    type="button"
                    onClick={() => setShowSlackWebhook((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                  >
                    <Webhook className="h-3.5 w-3.5" />
                    Add Webhook
                  </button>
                )}

                {item.provider === "custom_rest" && (
                  <button
                    type="button"
                    onClick={() => setShowRestForm((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    Configure Live API
                  </button>
                )}
              </div>

              {connected.length > 0 && (
                <div className="mt-4 space-y-2 border-t pt-3">
                  {connected.map((conn) => (
                    <div
                      key={conn.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-gray-50 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate font-medium text-gray-900">
                            {conn.name}
                          </span>
                          <StatusBadge integration={conn} />
                        </div>
                        {conn.accountLabel && (
                          <p className="mt-0.5 truncate text-gray-500">
                            {conn.accountLabel}
                          </p>
                        )}
                        {conn.lastError && (
                          <p className="mt-0.5 text-red-600">{conn.lastError}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === `test:${conn.id}`}
                          onClick={() => void handleTestConnection(conn.id)}
                          className="rounded border bg-white px-2 py-1 font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-50"
                        >
                          {busyId === `test:${conn.id}` ? "Testing..." : "Test"}
                        </button>
                        <button
                          type="button"
                          disabled={busyId === `del:${conn.id}`}
                          onClick={() => void handleDelete(conn.id)}
                          className="rounded border border-red-200 bg-white p-1 text-red-600 hover:bg-red-50 disabled:opacity-50"
                          title="Disconnect"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {showRestForm && (
        <form
          onSubmit={(e) => void handleCreateLiveRest(e)}
          className="space-y-4 rounded-xl border bg-white p-5 shadow-xs"
        >
          <h3 className="font-semibold text-gray-900">
            Configure Live Custom REST API
          </h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-gray-700">
                Connection Name
              </label>
              <input
                type="text"
                required
                value={restName}
                onChange={(e) => setRestName(e.target.value)}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700">
                Base URL (HTTPS)
              </label>
              <input
                type="url"
                required
                value={restBaseUrl}
                onChange={(e) => setRestBaseUrl(e.target.value)}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700">
                Authentication
              </label>
              <select
                value={restAuthType}
                onChange={(e) =>
                  setRestAuthType(e.target.value as "none" | "bearer" | "api_key")
                }
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              >
                <option value="none">None (Public API)</option>
                <option value="bearer">Bearer Token</option>
                <option value="api_key">API Key Header</option>
              </select>
            </div>
            {restAuthType === "api_key" && (
              <div>
                <label className="block text-xs font-medium text-gray-700">
                  Header Name
                </label>
                <input
                  type="text"
                  value={restApiKeyHeader}
                  onChange={(e) => setRestApiKeyHeader(e.target.value)}
                  className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                />
              </div>
            )}
            {restAuthType !== "none" && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-gray-700">
                  Secret Token / API Key (encrypted with AES-256-GCM on server)
                </label>
                <input
                  type="password"
                  required
                  value={restSecret}
                  onChange={(e) => setRestSecret(e.target.value)}
                  className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                />
              </div>
            )}
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={busyId === "live:custom_rest"}
              className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800"
            >
              Save Connection
            </button>
            <button
              type="button"
              onClick={() => setShowRestForm(false)}
              className="rounded-lg border px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {showSlackWebhook && (
        <form
          onSubmit={(e) => void handleCreateSlackWebhook(e)}
          className="space-y-4 rounded-xl border bg-white p-5 shadow-xs"
        >
          <h3 className="font-semibold text-gray-900">
            Connect Slack via Incoming Webhook
          </h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-gray-700">
                Webhook URL
              </label>
              <input
                type="url"
                required
                placeholder="https://hooks.slack.com/services/..."
                value={slackWebhookUrl}
                onChange={(e) => setSlackWebhookUrl(e.target.value)}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700">
                Default Channel
              </label>
              <input
                type="text"
                value={slackChannel}
                onChange={(e) => setSlackChannel(e.target.value)}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={busyId === "webhook:slack"}
              className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800"
            >
              Save Webhook
            </button>
            <button
              type="button"
              onClick={() => setShowSlackWebhook(false)}
              className="rounded-lg border px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {loading && (
        <p className="text-sm text-gray-500">Loading integrations...</p>
      )}
    </div>
  );
}
