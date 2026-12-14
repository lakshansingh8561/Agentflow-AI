
import type { WorkflowNode } from "@/modules/workflows/definitions/workflow.types";
import type { WorkflowExecutionContext } from "@/modules/workflows/execution/execution.context";
import type { WorkflowNodeExecutor } from "@/modules/workflows/execution/node-executor.types";
import type { NodeResult } from "@/modules/workflows/nodes/node.types";

import {
  ConditionNodeInputSchema,
  ConditionNodeOutputSchema,
} from "./condition.schema";
import type {
  ConditionNodeInput,
  ConditionNodeOutput,
  ConditionRule,
} from "./condition.types";

type ConditionWorkflowNode = Extract<
  WorkflowNode,
  { type: "condition" }
>;

interface ResolvedField {
  exists: boolean;
  value: unknown;
}

function resolveField(
  data: Record<string, unknown>,
  field: string,
): ResolvedField {
  const segments = field.split(".");
  let current: unknown = data;

  for (const segment of segments) {
    if (
      current === null ||
      typeof current !== "object" ||
      !Object.prototype.hasOwnProperty.call(current, segment)
    ) {
      return { exists: false, value: undefined };
    }

    current = (current as Record<string, unknown>)[segment];
  }

  return { exists: true, value: current };
}

function evaluateRule(
  rule: ConditionRule,
  data: Record<string, unknown>,
): boolean {
  const field = resolveField(data, rule.field);
  const actual = field.value;
  const expected = rule.value;

  switch (rule.operator) {
    case "equals":
      return field.exists && Object.is(actual, expected);

    case "not_equals":
      return !field.exists || !Object.is(actual, expected);

    case "greater_than":
      return (
        field.exists &&
        typeof actual === "number" &&
        typeof expected === "number" &&
        actual > expected
      );

    case "greater_than_or_equal":
      return (
        field.exists &&
        typeof actual === "number" &&
        typeof expected === "number" &&
        actual >= expected
      );

    case "less_than":
      return (
        field.exists &&
        typeof actual === "number" &&
        typeof expected === "number" &&
        actual < expected
      );

    case "less_than_or_equal":
      return (
        field.exists &&
        typeof actual === "number" &&
        typeof expected === "number" &&
        actual <= expected
      );

    case "contains":
      if (typeof actual === "string" && typeof expected === "string") {
        return actual.includes(expected);
      }

      if (Array.isArray(actual)) {
        return actual.some((item) => Object.is(item, expected));
      }

      return false;

    case "not_contains":
      if (typeof actual === "string" && typeof expected === "string") {
        return !actual.includes(expected);
      }

      if (Array.isArray(actual)) {
        return !actual.some((item) => Object.is(item, expected));
      }

      return false;

    case "exists":
      return field.exists && actual !== null && actual !== undefined;

    case "not_exists":
      return !field.exists || actual === null || actual === undefined;

    case "in":
      return Array.isArray(expected) &&
        expected.some((item) => Object.is(item, actual));

    case "not_in":
      return Array.isArray(expected) &&
        !expected.some((item) => Object.is(item, actual));
  }
}

export class ConditionNodeExecutor
  implements
    WorkflowNodeExecutor<
      ConditionWorkflowNode,
      ConditionNodeInput,
      ConditionNodeOutput
    >
{
  readonly nodeType = "condition" as const;

  async execute(
    node: ConditionWorkflowNode,
    input: ConditionNodeInput,
    _context: WorkflowExecutionContext,
  ): Promise<NodeResult<ConditionNodeOutput>> {
    try {
      const parsedInput = ConditionNodeInputSchema.safeParse(input);

      if (!parsedInput.success) {
        return {
          status: "failed",
          error: {
            code: "INVALID_CONDITION_INPUT",
            message: parsedInput.error.message,
            recoverable: false,
          },
        };
      }

      const evaluatedRules = node.config.rules.map((rule) => ({
        ruleId: rule.id,
        matched: evaluateRule(rule, parsedInput.data.data),
      }));

      const matched =
        node.config.logic === "or"
          ? evaluatedRules.some((rule) => rule.matched)
          : evaluatedRules.every((rule) => rule.matched);

      const output = ConditionNodeOutputSchema.parse({
        matched,
        branch: matched ? "true" : "false",
        evaluatedRules,
      });

      return {
        status: "completed",
        output,
        branch: output.branch,
      };
    } catch (error) {
      return {
        status: "failed",
        error: {
          code: "CONDITION_EXECUTION_FAILED",
          message:
            error instanceof Error
              ? error.message
              : "Condition execution failed.",
          recoverable: false,
        },
      };
    }
  }
}
