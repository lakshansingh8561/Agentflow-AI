import { z } from "zod";

// Validate the information required to create a business task.
export const TaskCreatorInputSchema = z.object({
  workspaceId: z.string().uuid(),

  customerId: z.string().uuid().optional(),

  title: z.string().trim().min(1).max(200),

  description: z.string().trim().max(5000).optional(),

  priority: z.enum(["low", "medium", "high"]).default("medium"),

  dueAt: z.string().datetime({ offset: true }).optional(),
});

// Validate the task returned after database creation.
export const TaskCreatorOutputSchema = z.object({
  id: z.string().uuid(),
  workspaceId: z.string().uuid(),
  customerId: z.string().uuid().nullable(),
  title: z.string(),
  description: z.string().nullable(),
  priority: z.enum(["low", "medium", "high"]),
  status: z.enum([
    "pending",
    "in_progress",
    "completed",
    "cancelled",
  ]),
  dueAt: z.date().nullable(),
  createdAt: z.date(),
});

export type TaskCreatorInput = z.infer<
  typeof TaskCreatorInputSchema
>;

export type TaskCreatorOutput = z.infer<
  typeof TaskCreatorOutputSchema
>;