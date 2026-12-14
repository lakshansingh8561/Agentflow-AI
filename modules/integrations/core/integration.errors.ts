export type IntegrationErrorCode =
  | "INTEGRATION_NOT_CONNECTED"
  | "CREDENTIALS_MISSING"
  | "CREDENTIALS_EXPIRED"
  | "OAUTH_NOT_CONFIGURED"
  | "OAUTH_REFRESH_FAILED"
  | "PROVIDER_RATE_LIMITED"
  | "PROVIDER_API_ERROR"
  | "INVALID_INTEGRATION_CONFIG"
  | "SSRF_BLOCKED";

export class IntegrationError extends Error {
  readonly code: IntegrationErrorCode;
  readonly recoverable: boolean;
  readonly statusCode?: number;

  constructor(
    code: IntegrationErrorCode,
    message: string,
    options?: { recoverable?: boolean; statusCode?: number; cause?: unknown },
  ) {
    super(message, options?.cause ? { cause: options.cause } : undefined);
    this.name = "IntegrationError";
    this.code = code;
    this.recoverable = options?.recoverable ?? false;
    this.statusCode = options?.statusCode;
  }
}
