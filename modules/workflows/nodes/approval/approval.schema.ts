import { z } from "zod";

/**
 * Approval Node configuration.
 */
export const ApprovalNodeConfigSchema = z.object({
  title: z.string().trim().min(1).max(200),

  description: z.string().trim().min(1).max(2000),
}).strict();

/**
 * Approval Node input.
 */
export const ApprovalNodeInputSchema = z.object({
  userId: z.string().uuid(),
  conversationId: z.string().uuid(),
  threadId: z.string().trim().min(1).optional(),

  toolCall: z.object({
    id: z.string().trim().min(1),
    name: z.string().trim().min(1),
    arguments: z.record(z.string(), z.unknown()),
  }).strict(),
}).strict();

/**
 * Approval Node output.
 */
export const ApprovalNodeOutputSchema = z.object({
  approvalId: z.string().uuid(),
  toolCallId: z.string().trim().min(1),
  status: z.enum(["pending", "approved", "rejected", "expired"]),
}).strict();