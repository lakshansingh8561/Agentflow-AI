
export class AIError extends Error {
  public readonly code: string;
  public readonly statusCode: number;

  constructor(
    message: string,
    code = "AI_GENERATION_FAILED",
    statusCode = 500,
  ) {
    super(message);
    this.name = "AIError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export function handleAIError(error: unknown): AIError {
  if (error instanceof AIError) {
    return error;
  }

  console.error("AI service error:", error);

  // Extract common error properties from provider SDK errors.
  const providerError =
    typeof error === "object" && error !== null
      ? (error as {
          message?: string;
          status?: number;
          statusCode?: number;
          code?: string;
        })
      : {};

  const message =
    typeof providerError.message === "string"
      ? providerError.message.toLowerCase()
      : "";

  const status =
    providerError.status ?? providerError.statusCode;

  const errorCode =
    typeof providerError.code === "string"
      ? providerError.code.toUpperCase()
      : "";

  // Handle exhausted Gemini quotas separately from rate limits.
  if (
    status === 429 &&
    (message.includes("quota") || message.includes("resource_exhausted"))
  ) {
    return new AIError(
      "The AI service quota has been exhausted. Please try again later.",
      "AI_QUOTA_EXCEEDED",
      429,
    );
  }

  // Handle rate limits.
  if (status === 429 || errorCode === "RESOURCE_EXHAUSTED") {
    return new AIError(
      "The AI service is receiving too many requests. Please try again shortly.",
      "AI_RATE_LIMIT_EXCEEDED",
      429,
    );
  }

  // Handle request timeouts.
  if (
    status === 408 ||
    status === 504 ||
    errorCode === "ETIMEDOUT" ||
    errorCode === "ESOCKETTIMEDOUT" ||
    message.includes("timed out") ||
    message.includes("timeout")
  ) {
    return new AIError(
      "The AI request timed out. Please try again.",
      "AI_REQUEST_TIMEOUT",
      408,
    );
  }

  // Handle temporary provider outages.
  if (status === 500 || status === 502 || status === 503) {
    return new AIError(
      "The AI service is temporarily unavailable. Please try again later.",
      "AI_SERVICE_UNAVAILABLE",
      503,
    );
  }

  // Handle network and connection failures.
  if (
    ["ECONNRESET", "ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "ECONNABORTED"].includes(
      errorCode,
    )
  ) {
    return new AIError(
      "Unable to connect to the AI service. Please check your connection and try again.",
      "AI_NETWORK_ERROR",
      503,
    );
  }

  // Preserve a safe generic response for unknown errors.
  return new AIError(
    "Unable to generate an AI response. Please try again.",
  );
}