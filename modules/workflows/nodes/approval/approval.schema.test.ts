import { describe, expect, it } from "vitest";

import {
  ApprovalNodeConfigSchema,
  ApprovalNodeInputSchema,
  ApprovalNodeOutputSchema,
} from "@/modules/workflows/nodes/approval/approval.schema";

describe("ApprovalNodeConfigSchema", () => {
  it("accepts valid configuration", () => {
    expect(
      ApprovalNodeConfigSchema.safeParse({
        title: "Approve follow-up task",
        description: "Review the task before creation.",
      }).success,
    ).toBe(true);
  });

  it("rejects an empty title", () => {
    expect(
      ApprovalNodeConfigSchema.safeParse({
        title: "",
        description: "Review the task.",
      }).success,
    ).toBe(false);
  });
});

describe("ApprovalNodeInputSchema", () => {
  const validInput = {
    userId: "550e8400-e29b-41d4-a716-446655440000",
    conversationId: "550e8400-e29b-41d4-a716-446655440001",
    toolCall: {
      id: "call-123",
      name: "task_creator",
      arguments: { workspaceId: "workspace-123" },
    },
  };

  it("accepts valid approval input", () => {
    expect(
      ApprovalNodeInputSchema.safeParse(validInput).success,
    ).toBe(true);
  });

  it("rejects invalid user IDs", () => {
    expect(
      ApprovalNodeInputSchema.safeParse({
        ...validInput,
        userId: "invalid",
      }).success,
    ).toBe(false);
  });

  it("rejects an empty tool name", () => {
    expect(
      ApprovalNodeInputSchema.safeParse({
        ...validInput,
        toolCall: { ...validInput.toolCall, name: "" },
      }).success,
    ).toBe(false);
  });
});

describe("ApprovalNodeOutputSchema", () => {
  it("accepts pending approval output", () => {
    expect(
      ApprovalNodeOutputSchema.safeParse({
        approvalId: "550e8400-e29b-41d4-a716-446655440002",
        toolCallId: "call-123",
        status: "pending",
      }).success,
    ).toBe(true);
  });

  it("rejects invalid approval status", () => {
    expect(
      ApprovalNodeOutputSchema.safeParse({
        approvalId: "550e8400-e29b-41d4-a716-446655440002",
        toolCallId: "call-123",
        status: "waiting",
      }).success,
    ).toBe(false);
  });
});