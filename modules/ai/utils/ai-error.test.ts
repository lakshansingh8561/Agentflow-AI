import { describe, expect, it } from "vitest";
import { AIError, handleAIError } from "./ai-error";

describe("handleAIError", () => {
  it("preserves existing AIError instances", () => {
    const error = new AIError("Rate limited", "RATE_LIMIT", 429);

    expect(handleAIError(error)).toBe(error);
  });

  it("identifies quota exhaustion", () => {
    const result = handleAIError({
      status: 429,
      message: "You have exceeded your quota.",
    });

    expect(result).toMatchObject({
      code: "AI_QUOTA_EXCEEDED",
      statusCode: 429,
    });
  });

  it("identifies rate limits", () => {
    const result = handleAIError({
      status: 429,
      message: "Too many requests.",
    });

    expect(result).toMatchObject({
      code: "AI_RATE_LIMIT_EXCEEDED",
      statusCode: 429,
    });
  });

  it("identifies request timeouts", () => {
    const result = handleAIError({
      code: "ETIMEDOUT",
      message: "Request timed out.",
    });

    expect(result).toMatchObject({
      code: "AI_REQUEST_TIMEOUT",
      statusCode: 408,
    });
  });

  it("identifies temporary provider outages", () => {
    const result = handleAIError({
      status: 503,
      message: "Service unavailable.",
    });

    expect(result).toMatchObject({
      code: "AI_SERVICE_UNAVAILABLE",
      statusCode: 503,
    });
  });

  it("identifies network failures", () => {
    const result = handleAIError({
      code: "ECONNRESET",
      message: "Connection reset.",
    });

    expect(result).toMatchObject({
      code: "AI_NETWORK_ERROR",
      statusCode: 503,
    });
  });

  it("uses a generic response for unknown errors", () => {
    const result = handleAIError(
      new Error("Unexpected provider failure"),
    );

    expect(result).toMatchObject({
      code: "AI_GENERATION_FAILED",
      statusCode: 500,
      message: "Unable to generate an AI response. Please try again.",
    });
  });
});