import type { z } from "zod";

import {
  ConditionNodeConfigSchema,
  ConditionNodeInputSchema,
  ConditionNodeOutputSchema,
  ConditionOperatorSchema,
  ConditionRuleSchema,
} from "./condition.schema";

export type ConditionOperator = z.infer<
  typeof ConditionOperatorSchema
>;

export type ConditionRule = z.infer<
  typeof ConditionRuleSchema
>;

export type ConditionNodeConfig = z.infer<
  typeof ConditionNodeConfigSchema
>;

export type ConditionNodeInput = z.infer<
  typeof ConditionNodeInputSchema
>;

export type ConditionNodeOutput = z.infer<
  typeof ConditionNodeOutputSchema
>;