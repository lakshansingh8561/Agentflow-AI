import type { z } from "zod";

import {
  AIAgentNodeConfigSchema,
  AIAgentNodeInputSchema,
  AIAgentNodeOutputSchema,
} from "./ai-agent.schema";

export type AIAgentNodeConfig = z.infer<
  typeof AIAgentNodeConfigSchema
>;

export type AIAgentNodeInput = z.infer<
  typeof AIAgentNodeInputSchema
>;

export type AIAgentNodeOutput = z.infer<
  typeof AIAgentNodeOutputSchema
>;