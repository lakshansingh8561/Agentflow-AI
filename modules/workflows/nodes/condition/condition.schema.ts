import { z } from "zod";

export const ConditionOperatorSchema = z.enum([
  "equals",
  "not_equals",
  "greater_than",
  "greater_than_or_equal",
  "less_than",
  "less_than_or_equal",
  "contains",
  "not_contains",
  "exists",
  "not_exists",
  "in",
  "not_in",
]);

export const ConditionRuleSchema = z.object({
  id: z.string().trim().min(1).max(128),
  field: z.string().trim().min(1).max(500),
  operator: ConditionOperatorSchema,
  value: z.unknown().optional(),
}).strict().superRefine((rule, context) => {
  if (
    !["exists", "not_exists"].includes(rule.operator) &&
    rule.value === undefined
  ) {
    context.addIssue({
      code: "custom",
      message: "A value is required for this operator.",
      path: ["value"],
    });
  }
});

export const ConditionNodeConfigSchema = z.object({
  logic: z.enum(["and", "or"]).default("and"),
  rules: z.array(ConditionRuleSchema).min(1).max(50),
}).strict();

export const ConditionNodeInputSchema = z.object({
  data: z.record(z.string(), z.unknown()),
}).strict();

export const ConditionNodeOutputSchema = z.object({
  matched: z.boolean(),
  branch: z.enum(["true", "false"]),
  evaluatedRules: z.array(z.object({
    ruleId: z.string(),
    matched: z.boolean(),
  }).strict()),
}).strict();