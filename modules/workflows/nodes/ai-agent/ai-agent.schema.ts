import { z } from "zod";

/**
 * AI Agent node configuration.
 */
export const AIAgentNodeConfigSchema = z.object({
  instruction: z.string().trim().min(1).max(10000),

  streamResponse: z.boolean().default(false),

  timeoutMs: z.number().int().positive().max(120000).optional(),
}).strict();

/**
 * AI Agent node input.
 */
export const AIAgentNodeInputSchema = z.object({
  userId: z.string().uuid(),
  conversationId: z.string().uuid(),
  threadId: z.string().trim().min(1).max(200),

  variables: z.record(z.string(), z.unknown()).default({}),
}).strict();

/**
 * AI Agent node output.
 */
export const AIAgentNodeOutputSchema = z.object({
  finalResponse: z.string(),

  status: z.enum([
    "completed",
    "failed",
    "cancelled",
  ]),

  threadId: z.string().trim().min(1),
}).strict();