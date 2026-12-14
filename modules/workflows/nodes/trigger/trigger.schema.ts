import { z } from "zod";

/**
 * Supported trigger mechanisms.
 */
export const TriggerTypeSchema = z.enum([
  "manual",
  "webhook",
  "event",
]);

/**
 * Trigger node configuration.
 */
export const TriggerNodeConfigSchema = z.object({
  triggerType: TriggerTypeSchema,

  eventName: z.string().trim().min(1).max(200).optional(),

  webhookPath: z.string().trim().min(1).max(500).optional(),
}).strict().superRefine((config, context) => {
  if (config.triggerType === "event" && !config.eventName) {
    context.addIssue({
      code: "custom",
      message: "Event name is required for event triggers.",
      path: ["eventName"],
    });
  }

  if (config.triggerType === "webhook" && !config.webhookPath) {
    context.addIssue({
      code: "custom",
      message: "Webhook path is required for webhook triggers.",
      path: ["webhookPath"],
    });
  }

  if (config.triggerType !== "event" && config.eventName !== undefined) {
    context.addIssue({
      code: "custom",
      message: "Event name is only allowed for event triggers.",
      path: ["eventName"],
    });
  }

  if (config.triggerType !== "webhook" && config.webhookPath !== undefined) {
    context.addIssue({
      code: "custom",
      message: "Webhook path is only allowed for webhook triggers.",
      path: ["webhookPath"],
    });
  }
});

/**
 * Trigger node input.
 */
export const TriggerNodeInputSchema = z.object({
  payload: z.record(z.string(), z.unknown()),
  triggeredAt: z.string().datetime(),
  source: z.string().trim().min(1),
}).strict();

/**
 * Trigger node output.
 */
export const TriggerNodeOutputSchema = z.object({
  eventName: z.string().trim().min(1),
  payload: z.record(z.string(), z.unknown()),
  triggeredAt: z.string().datetime(),
}).strict();