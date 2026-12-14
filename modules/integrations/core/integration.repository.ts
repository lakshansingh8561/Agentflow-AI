import "server-only";

import { Prisma } from "@/lib/generated/prisma/client";
import { withUser } from "@/lib/security/with-user";
import {
  decryptSecretPayload,
  encryptSecretPayload,
} from "@/lib/security/encryption";

import { IntegrationError } from "./integration.errors";
import type {
  DecryptedCredentials,
  IntegrationConfig,
  IntegrationMode,
  IntegrationProvider,
  IntegrationStatus,
  IntegrationSummary,
} from "./integration.types";

const INTEGRATION_PUBLIC_SELECT = {
  id: true,
  user_id: true,
  workspace_id: true,
  provider: true,
  name: true,
  mode: true,
  status: true,
  account_label: true,
  scopes: true,
  config: true,
  last_synced_at: true,
  last_error: true,
  created_at: true,
  updated_at: true,
} as const;

type IntegrationRow = Prisma.integrationsGetPayload<{
  select: typeof INTEGRATION_PUBLIC_SELECT;
}>;

function toSummary(row: IntegrationRow): IntegrationSummary {
  return {
    id: row.id,
    userId: row.user_id,
    workspaceId: row.workspace_id,
    provider: row.provider as IntegrationProvider,
    name: row.name,
    mode: row.mode as IntegrationMode,
    status: row.status as IntegrationStatus,
    accountLabel: row.account_label,
    scopes: row.scopes,
    config: (row.config as IntegrationConfig | null) ?? {},
    lastSyncedAt: row.last_synced_at ? row.last_synced_at.toISOString() : null,
    lastError: row.last_error,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

function toJsonValue(value: Record<string, unknown>): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

export async function listIntegrations(
  userId: string,
  workspaceId?: string,
): Promise<IntegrationSummary[]> {
  const rows = await withUser(userId, async (tx) => {
    return tx.integrations.findMany({
      where: {
        user_id: userId,
        ...(workspaceId ? { workspace_id: workspaceId } : {}),
      },
      select: INTEGRATION_PUBLIC_SELECT,
      orderBy: { created_at: "desc" },
    });
  });

  return rows.map(toSummary);
}

export async function getIntegrationById(
  integrationId: string,
  userId: string,
): Promise<IntegrationSummary | null> {
  const row = await withUser(userId, async (tx) => {
    return tx.integrations.findFirst({
      where: {
        id: integrationId,
        user_id: userId,
      },
      select: INTEGRATION_PUBLIC_SELECT,
    });
  });

  return row ? toSummary(row) : null;
}

export async function getActiveIntegrationForProvider(
  userId: string,
  provider: IntegrationProvider,
  integrationId?: string,
): Promise<IntegrationSummary> {
  const row = await withUser(userId, async (tx) => {
    if (integrationId) {
      return tx.integrations.findFirst({
        where: {
          id: integrationId,
          user_id: userId,
          provider,
        },
        select: INTEGRATION_PUBLIC_SELECT,
      });
    }

    return tx.integrations.findFirst({
      where: {
        user_id: userId,
        provider,
        status: "connected",
      },
      select: INTEGRATION_PUBLIC_SELECT,
      orderBy: [{ mode: "asc" }, { updated_at: "desc" }],
    });
  });

  if (!row || row.status === "disconnected") {
    throw new IntegrationError(
      "INTEGRATION_NOT_CONNECTED",
      `No active "${provider}" integration is connected. Connect it from the Integrations page first.`,
    );
  }

  return toSummary(row);
}

export interface UpsertIntegrationInput {
  integrationId?: string;
  userId: string;
  workspaceId?: string | null;
  provider: IntegrationProvider;
  name: string;
  mode: IntegrationMode;
  status?: IntegrationStatus;
  accountLabel?: string | null;
  scopes?: string[];
  config?: IntegrationConfig;
  credentials?: DecryptedCredentials;
}

export async function upsertIntegrationConnection(
  input: UpsertIntegrationInput,
): Promise<IntegrationSummary> {
  return withUser(input.userId, async (tx) => {
    const existing = input.integrationId
      ? await tx.integrations.findFirst({
          where: { id: input.integrationId, user_id: input.userId },
          select: { id: true },
        })
      : input.provider !== "custom_rest"
        ? await tx.integrations.findFirst({
            where: {
              user_id: input.userId,
              provider: input.provider,
              mode: input.mode,
            },
            select: { id: true },
          })
        : null;

    const now = new Date();
    const row = existing
      ? await tx.integrations.update({
          where: { id: existing.id },
          data: {
            name: input.name,
            mode: input.mode,
            status: input.status ?? "connected",
            account_label: input.accountLabel ?? null,
            scopes: input.scopes ?? [],
            config: toJsonValue(input.config ?? {}),
            last_error: null,
            last_synced_at: now,
            updated_at: now,
          },
          select: INTEGRATION_PUBLIC_SELECT,
        })
      : await tx.integrations.create({
          data: {
            user_id: input.userId,
            workspace_id: input.workspaceId ?? null,
            provider: input.provider,
            name: input.name,
            mode: input.mode,
            status: input.status ?? "connected",
            account_label: input.accountLabel ?? null,
            scopes: input.scopes ?? [],
            config: toJsonValue(input.config ?? {}),
            last_synced_at: now,
          },
          select: INTEGRATION_PUBLIC_SELECT,
        });

    if (input.credentials) {
      const encrypted = encryptSecretPayload(
        input.credentials as Record<string, unknown>,
      );
      const expiresAt = input.credentials.expiresAt
        ? new Date(input.credentials.expiresAt)
        : null;

      await tx.integration_credentials.upsert({
        where: { integration_id: row.id },
        create: {
          integration_id: row.id,
          user_id: input.userId,
          ...encrypted,
          expires_at: expiresAt,
        },
        update: {
          ...encrypted,
          expires_at: expiresAt,
          updated_at: now,
        },
      });
    }

    return toSummary(row);
  });
}

export async function getDecryptedCredentials(
  integrationId: string,
  userId: string,
): Promise<DecryptedCredentials | null> {
  const record = await withUser(userId, async (tx) => {
    return tx.integration_credentials.findFirst({
      where: {
        integration_id: integrationId,
        user_id: userId,
      },
      select: {
        encrypted_payload: true,
        iv: true,
        auth_tag: true,
        key_version: true,
      },
    });
  });

  if (!record) {
    return null;
  }

  return decryptSecretPayload<DecryptedCredentials>(record);
}

export async function saveEncryptedCredentials(
  integrationId: string,
  userId: string,
  credentials: DecryptedCredentials,
): Promise<void> {
  const encrypted = encryptSecretPayload(
    credentials as Record<string, unknown>,
  );
  const expiresAt = credentials.expiresAt
    ? new Date(credentials.expiresAt)
    : null;

  await withUser(userId, async (tx) => {
    await tx.integration_credentials.upsert({
      where: { integration_id: integrationId },
      create: {
        integration_id: integrationId,
        user_id: userId,
        ...encrypted,
        expires_at: expiresAt,
      },
      update: {
        ...encrypted,
        expires_at: expiresAt,
        updated_at: new Date(),
      },
    });
  });
}

export async function updateIntegrationStatus(
  integrationId: string,
  userId: string,
  update: {
    status?: IntegrationStatus;
    mode?: IntegrationMode;
    config?: IntegrationConfig;
    lastError?: string | null;
    lastSyncedAt?: Date | null;
  },
): Promise<IntegrationSummary | null> {
  const row = await withUser(userId, async (tx) => {
    const existing = await tx.integrations.findFirst({
      where: { id: integrationId, user_id: userId },
      select: { id: true },
    });

    if (!existing) {
      return null;
    }

    return tx.integrations.update({
      where: { id: integrationId },
      data: {
        ...(update.status !== undefined ? { status: update.status } : {}),
        ...(update.mode !== undefined ? { mode: update.mode } : {}),
        ...(update.config !== undefined
          ? { config: toJsonValue(update.config) }
          : {}),
        ...(update.lastError !== undefined
          ? { last_error: update.lastError }
          : {}),
        ...(update.lastSyncedAt !== undefined
          ? { last_synced_at: update.lastSyncedAt }
          : {}),
        updated_at: new Date(),
      },
      select: INTEGRATION_PUBLIC_SELECT,
    });
  });

  return row ? toSummary(row) : null;
}

export async function deleteIntegration(
  integrationId: string,
  userId: string,
): Promise<boolean> {
  return withUser(userId, async (tx) => {
    const result = await tx.integrations.deleteMany({
      where: {
        id: integrationId,
        user_id: userId,
      },
    });
    return result.count > 0;
  });
}
