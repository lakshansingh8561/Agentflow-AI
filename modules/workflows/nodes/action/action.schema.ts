
import { z } from "zod";

/**
 * Action Node configuration.
 */
export const ActionNodeConfigSchema = z.object({
  toolName: z.string().trim().min(1).max(128),

  arguments: z.record(z.string(), z.unknown()).default({}),

  timeoutMs: z.number().int().positive().max(120000).optional(),
}).strict();

/**
 * Action Node input.
 *
 * Additional properties are mapped dynamically and become tool arguments.
 */
export const ActionNodeInputSchema = z.object({
  userId: z.string().uuid(),
  conversationId: z.string().uuid(),
  threadId: z.string().trim().min(1).optional(),
  approvalId: z.string().uuid().optional(),
  toolCallId: z.string().trim().min(1).optional(),
}).passthrough();

/**
 * Action Node output.
 */
export const ActionNodeOutputSchema = z.object({
  toolCallId: z.string().min(1),
  toolName: z.string().min(1),
  success: z.boolean(),
  result: z.unknown().optional(),
  error: z.string().optional(),
}).strict();
