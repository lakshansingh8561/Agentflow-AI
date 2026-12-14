import { describe, expect, it } from "vitest";

import type { WorkflowExecutionContext } from "@/modules/workflows/execution/execution.context";
import type { WorkflowNode } from "@/modules/workflows/definitions/workflow.types";

import { TriggerNodeExecutor } from "./trigger.executor";

type TriggerWorkflowNode = Extract<
  WorkflowNode,
  { type: "trigger" }
>;

const executor = new TriggerNodeExecutor();

const node: TriggerWorkflowNode = {
  id: "trigger-1",
  type: "trigger",
  name: "New Customer",
  config: {
    triggerType: "manual",
  },
};

const context: WorkflowExecutionContext = {
  executionId: "execution-1",
  workflowId: "workflow-1",
  workflowVersion: 1,
  userId: "user-1",
  conversationId: "conversation-1",
  variables: {},
};

const validInput = {
  payload: {
    customerId: "customer-123",
    name: "John",
  },
  triggeredAt: "2026-12-07T09:00:00.000Z",
  source: "manual",
};

describe("TriggerNodeExecutor", () => {
  it("should execute a valid manual trigger", async () => {
    const result = await executor.execute(
      node,
      validInput,
      context,
    );

    expect(result.status).toBe("completed");
    expect(result.output).toEqual({
      eventName: "New Customer",
      payload: validInput.payload,
      triggeredAt: validInput.triggeredAt,
    });
  });

  it("should use the configured event name", async () => {
    const eventNode: TriggerWorkflowNode = {
      ...node,
      config: {
        triggerType: "event",
        eventName: "customer.registered",
      },
    };

    const result = await executor.execute(
      eventNode,
      validInput,
      context,
    );

    expect(result.output?.eventName).toBe(
      "customer.registered",
    );
  });

  it("should reject invalid trigger input", async () => {
    const result = await executor.execute(
      node,
      {
        payload: {},
        triggeredAt: "invalid-date",
        source: "manual",
      },
      context,
    );

    expect(result.status).toBe("failed");
    expect(result.error?.code).toBe(
      "INVALID_TRIGGER_INPUT",
    );
  });

  it("should preserve the trigger payload", async () => {
    const result = await executor.execute(
      node,
      validInput,
      context,
    );

    expect(result.output?.payload).toEqual(
      validInput.payload,
    );
  });

  it("should identify itself as a trigger executor", () => {
    expect(executor.nodeType).toBe("trigger");
  });
});