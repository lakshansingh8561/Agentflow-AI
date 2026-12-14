import type { z } from "zod";

import {
  TriggerNodeConfigSchema,
  TriggerNodeInputSchema,
  TriggerNodeOutputSchema,
  TriggerTypeSchema,
} from "./trigger.schema";

export type TriggerType = z.infer<typeof TriggerTypeSchema>;

export type TriggerNodeConfig = z.infer<
  typeof TriggerNodeConfigSchema
>;

export type TriggerNodeInput = z.infer<
  typeof TriggerNodeInputSchema
>;

export type TriggerNodeOutput = z.infer<
  typeof TriggerNodeOutputSchema
>;