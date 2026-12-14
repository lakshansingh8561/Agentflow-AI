import { describe, expect, it } from "vitest";

import {
  ConditionNodeConfigSchema,
  ConditionNodeInputSchema,
  ConditionNodeOutputSchema,
} from "./condition.schema";

describe("ConditionNodeConfigSchema", () => {
  it("accepts valid condition rules", () => {
    expect(
      ConditionNodeConfigSchema.safeParse({
        logic: "and",
        rules: [
          {
            id: "rule-1",
            field: "customer.totalOrders",
            operator: "greater_than",
            value: 5,
          },
        ],
      }).success,
    ).toBe(true);
  });

  it("defaults logic to and", () => {
    const result = ConditionNodeConfigSchema.parse({
      rules: [
        {
          id: "rule-1",
          field: "customer.status",
          operator: "equals",
          value: "active",
        },
      ],
    });

    expect(result.logic).toBe("and");
  });

  it("accepts or logic", () => {
    expect(
      ConditionNodeConfigSchema.safeParse({
        logic: "or",
        rules: [
          {
            id: "rule-1",
            field: "customer.status",
            operator: "equals",
            value: "active",
          },
        ],
      }).success,
    ).toBe(true);
  });

  it("rejects an empty rules array", () => {
    expect(
      ConditionNodeConfigSchema.safeParse({
        rules: [],
      }).success,
    ).toBe(false);
  });

  it("rejects a rule without an ID", () => {
    expect(
      ConditionNodeConfigSchema.safeParse({
        rules: [
          {
            field: "customer.status",
            operator: "equals",
            value: "active",
          },
        ],
      }).success,
    ).toBe(false);
  });

  it("rejects an unsupported operator", () => {
    expect(
      ConditionNodeConfigSchema.safeParse({
        rules: [
          {
            id: "rule-1",
            field: "customer.status",
            operator: "matches_regex",
            value: "active",
          },
        ],
      }).success,
    ).toBe(false);
  });

  it("rejects a rule without a value when the operator requires one", () => {
    expect(
      ConditionNodeConfigSchema.safeParse({
        rules: [
          {
            id: "rule-1",
            field: "customer.totalOrders",
            operator: "greater_than",
          },
        ],
      }).success,
    ).toBe(false);
  });

  it("allows exists operator without a value", () => {
    expect(
      ConditionNodeConfigSchema.safeParse({
        rules: [
          {
            id: "rule-1",
            field: "customer.email",
            operator: "exists",
          },
        ],
      }).success,
    ).toBe(true);
  });
});

describe("ConditionNodeInputSchema", () => {
  it("accepts valid input data", () => {
    expect(
      ConditionNodeInputSchema.safeParse({
        data: {
          customer: {
            totalOrders: 10,
            status: "active",
          },
        },
      }).success,
    ).toBe(true);
  });

  it("rejects input without data", () => {
    expect(
      ConditionNodeInputSchema.safeParse({}).success,
    ).toBe(false);
  });
});

describe("ConditionNodeOutputSchema", () => {
  it("accepts a matched true branch", () => {
    expect(
      ConditionNodeOutputSchema.safeParse({
        matched: true,
        branch: "true",
        evaluatedRules: [
          {
            ruleId: "rule-1",
            matched: true,
          },
        ],
      }).success,
    ).toBe(true);
  });

  it("accepts a false branch", () => {
    expect(
      ConditionNodeOutputSchema.safeParse({
        matched: false,
        branch: "false",
        evaluatedRules: [
          {
            ruleId: "rule-1",
            matched: false,
          },
        ],
      }).success,
    ).toBe(true);
  });

  it("rejects an unsupported branch", () => {
    expect(
      ConditionNodeOutputSchema.safeParse({
        matched: true,
        branch: "success",
        evaluatedRules: [],
      }).success,
    ).toBe(false);
  });
});