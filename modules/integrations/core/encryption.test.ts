import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import {
  decryptSecretPayload,
  encryptSecretPayload,
} from "@/lib/security/encryption";

describe("encryption utility", () => {
  const originalKey = process.env.INTEGRATION_ENCRYPTION_KEY;

  beforeEach(() => {
    process.env.INTEGRATION_ENCRYPTION_KEY = randomBytes(32).toString("hex");
  });

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.INTEGRATION_ENCRYPTION_KEY;
    } else {
      process.env.INTEGRATION_ENCRYPTION_KEY = originalKey;
    }
  });

  it("encrypts and decrypts payloads round-trip", () => {
    const secret = {
      accessToken: "ya29.test-token",
      refreshToken: "1//test-refresh",
      apiKey: "sk_live_123",
    };

    const encrypted = encryptSecretPayload(secret);
    expect(encrypted.encrypted_payload).toBeTruthy();
    expect(encrypted.encrypted_payload).not.toContain("ya29.test-token");
    expect(encrypted.iv).toBeTruthy();
    expect(encrypted.auth_tag).toBeTruthy();
    expect(encrypted.key_version).toBe(1);

    const decrypted = decryptSecretPayload<typeof secret>(encrypted);
    expect(decrypted).toEqual(secret);
  });

  it("rejects tampered ciphertext via GCM auth tag", () => {
    const encrypted = encryptSecretPayload({ token: "secret" });
    const tampered = {
      ...encrypted,
      encrypted_payload: Buffer.from("tampered-data").toString("base64"),
    };

    expect(() => decryptSecretPayload(tampered)).toThrow();
  });

  it("supports 32-byte base64 keys", () => {
    process.env.INTEGRATION_ENCRYPTION_KEY = randomBytes(32).toString("base64");
    const encrypted = encryptSecretPayload({ apiKey: "abc" });
    expect(decryptSecretPayload<{ apiKey: string }>(encrypted)).toEqual({
      apiKey: "abc",
    });
  });

  it("throws a clear error when INTEGRATION_ENCRYPTION_KEY is missing", () => {
    delete process.env.INTEGRATION_ENCRYPTION_KEY;
    expect(() => encryptSecretPayload({ a: 1 })).toThrow(
      /INTEGRATION_ENCRYPTION_KEY/,
    );
  });
});
