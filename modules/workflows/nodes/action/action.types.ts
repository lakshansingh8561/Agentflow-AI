import type { z } from "zod";

import type {
  ActionNodeConfigSchema,
  ActionNodeInputSchema,
  ActionNodeOutputSchema,
} from "@/modules/workflows/nodes/action/action.schema";

export type ActionNodeConfig = z.infer<typeof ActionNodeConfigSchema>;

export type ActionNodeInput = z.infer<typeof ActionNodeInputSchema>;

export type ActionNodeOutput = z.infer<typeof ActionNodeOutputSchema>;