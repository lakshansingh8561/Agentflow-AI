
/**
 * AgentFlow AI Response Schema
 *
 * Defines the expected structure of an AI response.
 *
 * Zod validates response data at runtime, while TypeScript
 * provides type safety during development.
 */

import { z } from "zod";

/**
 * Validates token usage information returned by an AI provider.
 *
 * All token counts are optional because some providers
 * may not return complete usage information.
 */
export const AIUsageSchema = z.object({
  inputTokens: z.number().int().nonnegative().optional(),
  outputTokens: z.number().int().nonnegative().optional(),
  totalTokens: z.number().int().nonnegative().optional(),
});

/**
 * Validates the standardized response returned by AgentFlow AI.
 *
 * The schema ensures that every successful AI response contains
 * generated content, a model identifier, and a supported provider.
 */
export const AIResponseSchema = z.object({
  /** Generated text returned by the AI model. */
  content: z.string().min(1, "AI response content cannot be empty."),

  /** Name of the AI model used for generation. */
  model: z.string().min(1, "AI model name is required."),

  /** Identifies the provider that generated the response. */
  provider: z.enum(["gemini"]),

  /** Optional token usage information. */
  usage: AIUsageSchema.optional(),
});

/**
 * Derives the TypeScript response type directly from the schema.
 *
 * This keeps runtime validation and compile-time types consistent.
 */
export type ValidatedAIResponse = z.infer<typeof AIResponseSchema>;
