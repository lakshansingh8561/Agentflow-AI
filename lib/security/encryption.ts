import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH_BYTES = 12;
const KEY_LENGTH_BYTES = 32;
const CURRENT_KEY_VERSION = 1;

export interface EncryptedPayloadRecord {
  encrypted_payload: string;
  iv: string;
  auth_tag: string;
  key_version: number;
}

/**
 * Resolves the 32-byte encryption key from `INTEGRATION_ENCRYPTION_KEY`.
 * Accepts either a 64-char hex string or a 32-byte base64 string.
 */
function resolveEncryptionKey(): Buffer {
  const raw = process.env.INTEGRATION_ENCRYPTION_KEY?.trim();

  if (!raw) {
    throw new Error(
      "INTEGRATION_ENCRYPTION_KEY is not configured. Generate one with: node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\"",
    );
  }

  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, "hex");
  }

  const base64Key = Buffer.from(raw, "base64");
  if (base64Key.length === KEY_LENGTH_BYTES) {
    return base64Key;
  }

  throw new Error(
    "INTEGRATION_ENCRYPTION_KEY must be a 64-character hex string or a 32-byte base64 string.",
  );
}

/**
 * Encrypts a JSON-serializable secret object using AES-256-GCM.
 */
export function encryptSecretPayload(
  payload: Record<string, unknown>,
): EncryptedPayloadRecord {
  const key = resolveEncryptionKey();
  const iv = randomBytes(IV_LENGTH_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);

  const plaintext = JSON.stringify(payload);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return {
    encrypted_payload: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    auth_tag: authTag.toString("base64"),
    key_version: CURRENT_KEY_VERSION,
  };
}

/**
 * Decrypts an AES-256-GCM encrypted secret payload back into a typed object.
 */
export function decryptSecretPayload<T = Record<string, unknown>>(
  record: Pick<
    EncryptedPayloadRecord,
    "encrypted_payload" | "iv" | "auth_tag"
  >,
): T {
  const key = resolveEncryptionKey();
  const iv = Buffer.from(record.iv, "base64");
  const authTag = Buffer.from(record.auth_tag, "base64");
  const ciphertext = Buffer.from(record.encrypted_payload, "base64");

  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString("utf8");

  return JSON.parse(decrypted) as T;
}
