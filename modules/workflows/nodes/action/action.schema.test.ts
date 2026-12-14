import { describe, expect, it } from "vitest";

import {
  ActionNodeConfigSchema,
  ActionNodeInputSchema,
  ActionNodeOutputSchema,
} from "@/modules/workflows/nodes/action/action.schema";

describe("ActionNodeConfigSchema", () => {
  it("accepts a valid action configuration", () => {
    expect(
      ActionNodeConfigSchema.safeParse({
        toolName: "customer_search",
        arguments: { name: "Rahul" },
      }).success,
    ).toBe(true);
  });

  it("rejects an empty tool name", () => {
    expect(
      ActionNodeConfigSchema.safeParse({
        toolName: "",
      }).success,
    ).toBe(false);
  });

  it("rejects an invalid timeout", () => {
    expect(
      ActionNodeConfigSchema.safeParse({
        toolName: "task_creator",
        timeoutMs: 0,
      }).success,
    ).toBe(false);
  });
});

describe("ActionNodeInputSchema", () => {
  it("accepts valid runtime input", () => {
    expect(
      ActionNodeInputSchema.safeParse({
        userId: "550e8400-e29b-41d4-a716-446655440000",
        conversationId: "550e8400-e29b-41d4-a716-446655440001",
      }).success,
    ).toBe(true);
  });

  it("rejects invalid user IDs", () => {
    expect(
      ActionNodeInputSchema.safeParse({
        userId: "invalid",
        conversationId: "550e8400-e29b-41d4-a716-446655440001",
      }).success,
    ).toBe(false);
  });
});

describe("ActionNodeOutputSchema", () => {
  it("accepts a successful tool result", () => {
    expect(
      ActionNodeOutputSchema.safeParse({
        toolCallId: "call-1",
        toolName: "customer_search",
        success: true,
        result: { customers: [] },
      }).success,
    ).toBe(true);
  });

  it("accepts a failed tool result", () => {
    expect(
      ActionNodeOutputSchema.safeParse({
        toolCallId: "call-1",
        toolName: "task_creator",
        success: false,
        error: "Approval required",
      }).success,
    ).toBe(true);
  });
});