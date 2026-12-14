import { z } from "zod";

// Only explicitly supported business resources can be queried.
export const DatabaseReaderInputSchema = z.object({
  workspaceId: z.string().uuid(),

  resource: z.enum(["customers", "tasks"]),

  // Optional ID to retrieve a specific record.
  recordId: z.string().uuid().optional(),

  limit: z.number().int().min(1).max(100).default(20),

  offset: z.number().int().min(0).default(0),
});

// Customer records returned by the reader.
const CustomerRecordSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  company: z.string().nullable(),
  notes: z.string().nullable(),
  createdAt: z.date(),
});

// Task records returned by the reader.
const TaskRecordSchema = z.object({
  id: z.string().uuid(),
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

// A consistent response structure for both resources.
export const DatabaseReaderOutputSchema = z.object({
  resource: z.enum(["customers", "tasks"]),

  customers: z.array(CustomerRecordSchema),

  tasks: z.array(TaskRecordSchema),

  count: z.number().int().nonnegative(),

  limit: z.number().int(),

  offset: z.number().int(),
});

export type DatabaseReaderInput = z.infer<
  typeof DatabaseReaderInputSchema
>;

export type DatabaseReaderOutput = z.infer<
  typeof DatabaseReaderOutputSchema
>;