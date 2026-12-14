
/**
 * AgentFlow AI Response Schema Tests
 *
 * Tests the Zod response schema independently of the AI provider.
 *
 * These tests verify that valid responses are accepted and
 * malformed responses are rejected before reaching the API.
 */

import { describe, it, expect } from "vitest";

import { AIResponseSchema } from "./ai-response.schema";

describe("AIResponseSchema", () => {
  /**
   * A valid response should pass all schema validations.
   */
  it("accepts a valid Gemini response", () => {
    const response = {
      content: "AgentFlow AI helps manage business workflows.",
      model: "gemini-3.5-flash-lite",
      provider: "gemini",
      usage: {
        inputTokens: 100,
        outputTokens: 50,
        totalTokens: 150,
      },
    };

    const result = AIResponseSchema.safeParse(response);

    expect(result.success).toBe(true);
  });

  /**
   * Empty generated content should not be accepted.
   */
  it("rejects empty response content", () => {
    const response = {
      content: "",
      model: "gemini-3.5-flash-lite",
      provider: "gemini",
    };

    const result = AIResponseSchema.safeParse(response);

    expect(result.success).toBe(false);
  });

  /**
   * A model identifier is required for every response.
   */
  it("rejects a missing model name", () => {
    const response = {
      content: "Generated response.",
      provider: "gemini",
    };

    const result = AIResponseSchema.safeParse(response);

    expect(result.success).toBe(false);
  });

  /**
   * Only providers explicitly supported by the schema are accepted.
   */
  it("rejects an unsupported AI provider", () => {
    const response = {
      content: "Generated response.",
      model: "some-model",
      provider: "unknown-provider",
    };

    const result = AIResponseSchema.safeParse(response);

    expect(result.success).toBe(false);
  });

  /**
   * Token usage values cannot be negative.
   */
  it("rejects negative token counts", () => {
    const response = {
      content: "Generated response.",
      model: "gemini-3.5-flash-lite",
      provider: "gemini",
      usage: {
        inputTokens: -10,
      },
    };

    const result = AIResponseSchema.safeParse(response);

    expect(result.success).toBe(false);
  });

  /**
   * Usage metadata is optional because providers may omit it.
   */
  it("accepts a response without usage metadata", () => {
    const response = {
      content: "Generated response.",
      model: "gemini-3.5-flash-lite",
      provider: "gemini",
    };

    const result = AIResponseSchema.safeParse(response);

    expect(result.success).toBe(true);
  });
});
