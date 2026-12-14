import { describe, expect, it } from "vitest";

import {
  AIAgentNodeConfigSchema,
  AIAgentNodeInputSchema,
  AIAgentNodeOutputSchema,
} from "./ai-agent.schema";

describe("AIAgentNodeConfigSchema", () => {
  it("accepts valid configuration", () => {
    expect(
      AIAgentNodeConfigSchema.safeParse({
        instruction: "Analyze the customer",
      }).success,
    ).toBe(true);
  });

  it("applies the default streamResponse value", () => {
    const result = AIAgentNodeConfigSchema.parse({
      instruction: "Analyze the customer",
    });

    expect(result.streamResponse).toBe(false);
  });

  it("accepts a valid timeout", () => {
    expect(
      AIAgentNodeConfigSchema.safeParse({
        instruction: "Analyze the customer",
        timeoutMs: 30000,
      }).success,
    ).toBe(true);
  });

  it("rejects an empty instruction", () => {
    expect(
      AIAgentNodeConfigSchema.safeParse({
        instruction: " ",
      }).success,
    ).toBe(false);
  });

  it("rejects a timeout above the maximum", () => {
    expect(
      AIAgentNodeConfigSchema.safeParse({
        instruction: "Analyze the customer",
        timeoutMs: 150000,
      }).success,
    ).toBe(false);
  });
});

describe("AIAgentNodeInputSchema", () => {
  it("accepts valid input", () => {
    expect(
      AIAgentNodeInputSchema.safeParse({
        userId: "550e8400-e29b-41d4-a716-446655440000",
        conversationId: "550e8400-e29b-41d4-a716-446655440001",
        threadId: "workflow-thread-123",
        variables: {
          customerId: "customer-123",
        },
      }).success,
    ).toBe(true);
  });

  it("rejects an invalid user ID", () => {
    expect(
      AIAgentNodeInputSchema.safeParse({
        userId: "invalid",
        conversationId: "550e8400-e29b-41d4-a716-446655440001",
        threadId: "workflow-thread-123",
      }).success,
    ).toBe(false);
  });

  it("defaults variables to an empty object", () => {
    const result = AIAgentNodeInputSchema.parse({
      userId: "550e8400-e29b-41d4-a716-446655440000",
      conversationId: "550e8400-e29b-41d4-a716-446655440001",
      threadId: "workflow-thread-123",
    });

    expect(result.variables).toEqual({});
  });
});

describe("AIAgentNodeOutputSchema", () => {
  it("accepts successful output", () => {
    expect(
      AIAgentNodeOutputSchema.safeParse({
        finalResponse: "Customer analysis completed",
        status: "completed",
        threadId: "workflow-thread-123",
      }).success,
    ).toBe(true);
  });

  it("accepts failed output", () => {
    expect(
      AIAgentNodeOutputSchema.safeParse({
        finalResponse: "Agent execution failed",
        status: "failed",
        threadId: "workflow-thread-123",
      }).success,
    ).toBe(true);
  });

  it("rejects an unsupported status", () => {
    expect(
      AIAgentNodeOutputSchema.safeParse({
        finalResponse: "Completed",
        status: "running",
        threadId: "workflow-thread-123",
      }).success,
    ).toBe(false);
  });
});