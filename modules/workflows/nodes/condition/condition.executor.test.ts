
import { describe, expect, it } from "vitest";

import type { WorkflowNode } from "@/modules/workflows/definitions/workflow.types";
import type { WorkflowExecutionContext } from "@/modules/workflows/execution/execution.context";

import { ConditionNodeExecutor } from "./condition.executor";

type ConditionWorkflowNode = Extract<
  WorkflowNode,
  { type: "condition" }
>;

const executor = new ConditionNodeExecutor();

const context: WorkflowExecutionContext = {
  executionId: "execution-1",
  workflowId: "workflow-1",
  workflowVersion: 1,
  userId: "user-1",
  conversationId: "conversation-1",
  variables: {},
};

function createNode(
  rules: ConditionWorkflowNode["config"]["rules"],
  logic: "and" | "or" = "and",
): ConditionWorkflowNode {
  return {
    id: "condition-1",
    type: "condition",
    name: "Check Customer",
    config: {
      logic,
      rules,
    },
  };
}

describe("ConditionNodeExecutor", () => {
  it("identifies itself as a condition executor", () => {
    expect(executor.nodeType).toBe("condition");
  });

  it("evaluates an equals condition", async () => {
    const node = createNode([
      {
        id: "rule-1",
        field: "status",
        operator: "equals",
        value: "active",
      },
    ]);

    const result = await executor.execute(
      node,
      { data: { status: "active" } },
      context,
    );

    expect(result.status).toBe("completed");
    expect(result.output?.matched).toBe(true);
    expect(result.branch).toBe("true");
  });

  it("evaluates AND conditions", async () => {
    const node = createNode([
      {
        id: "rule-1",
        field: "status",
        operator: "equals",
        value: "active",
      },
      {
        id: "rule-2",
        field: "score",
        operator: "greater_than",
        value: 50,
      },
    ]);

    const result = await executor.execute(
      node,
      { data: { status: "active", score: 80 } },
      context,
    );

    expect(result.output?.matched).toBe(true);
    expect(result.output?.evaluatedRules).toHaveLength(2);
  });

  it("evaluates OR conditions", async () => {
    const node = createNode(
      [
        {
          id: "rule-1",
          field: "status",
          operator: "equals",
          value: "active",
        },
        {
          id: "rule-2",
          field: "score",
          operator: "greater_than",
          value: 50,
        },
      ],
      "or",
    );

    const result = await executor.execute(
      node,
      { data: { status: "inactive", score: 80 } },
      context,
    );

    expect(result.output?.matched).toBe(true);
    expect(result.branch).toBe("true");
  });

  it("returns the false branch when conditions do not match", async () => {
    const node = createNode([
      {
        id: "rule-1",
        field: "score",
        operator: "greater_than",
        value: 100,
      },
    ]);

    const result = await executor.execute(
      node,
      { data: { score: 50 } },
      context,
    );

    expect(result.output?.matched).toBe(false);
    expect(result.branch).toBe("false");
  });

  it("resolves nested field paths", async () => {
    const node = createNode([
      {
        id: "rule-1",
        field: "customer.email",
        operator: "equals",
        value: "user@example.com",
      },
    ]);

    const result = await executor.execute(
      node,
      {
        data: {
          customer: {
            email: "user@example.com",
          },
        },
      },
      context,
    );

    expect(result.output?.matched).toBe(true);
  });

  it("evaluates contains for strings and arrays", async () => {
    const node = createNode([
      {
        id: "rule-1",
        field: "name",
        operator: "contains",
        value: "Rah",
      },
      {
        id: "rule-2",
        field: "tags",
        operator: "contains",
        value: "priority",
      },
    ]);

    const result = await executor.execute(
      node,
      {
        data: {
          name: "Rahul",
          tags: ["new", "priority"],
        },
      },
      context,
    );

    expect(result.output?.matched).toBe(true);
  });

  it("evaluates existence conditions", async () => {
    const node = createNode([
      {
        id: "rule-1",
        field: "email",
        operator: "exists",
      },
    ]);

    const result = await executor.execute(
      node,
      { data: { email: "user@example.com" } },
      context,
    );

    expect(result.output?.matched).toBe(true);
  });

  it("rejects invalid condition input", async () => {
    const node = createNode([
      {
        id: "rule-1",
        field: "status",
        operator: "equals",
        value: "active",
      },
    ]);

    const result = await executor.execute(
      node,
      { invalid: true } as never,
      context,
    );

    expect(result.status).toBe("failed");
    expect(result.error?.code).toBe("INVALID_CONDITION_INPUT");
  });
});
