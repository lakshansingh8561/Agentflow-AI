import { describe, expect, it } from "vitest";

import type { WorkflowDefinition } from "@/modules/workflows/definitions/workflow.types";
import { dryRunWorkflow } from "./workflow-dry-run.service";

const sampleWorkflow: WorkflowDefinition = {
  id: "wf-dry-run",
  name: "Dry Run Test",
  version: 1,
  status: "draft",
  settings: {},
  nodes: [
    {
      id: "trigger-1",
      name: "Manual Trigger",
      type: "trigger",
      config: { triggerType: "manual" },
    },
    {
      id: "cond-1",
      name: "Amount Check",
      type: "condition",
      config: {
        logic: "and",
        rules: [
          {
            id: "rule-1",
            field: "amount",
            operator: "greater_than",
            value: 100,
          },
        ],
      },
      inputMapping: {
        amount: "{{trigger.amount}}",
      },
    },
    {
      id: "approval-1",
      name: "Manager Approval",
      type: "approval",
      config: {
        title: "Approve high value",
        description: "Amount exceeded 100",
      },
    },
    {
      id: "action-1",
      name: "Create Task",
      type: "action",
      config: {
        toolName: "task_creator",
        arguments: { title: "Standard follow-up" },
      },
    },
  ],
  edges: [
    { id: "e1", source: "trigger-1", target: "cond-1" },
    { id: "e2", source: "cond-1", target: "approval-1", sourceHandle: "true" },
    { id: "e3", source: "cond-1", target: "action-1", sourceHandle: "false" },
  ],
};

describe("dryRunWorkflow", () => {
  it("routes down the true branch when condition matches", async () => {
    const result = await dryRunWorkflow({
      workflow: sampleWorkflow,
      userId: "00000000-0000-0000-0000-000000000001",
      triggerInput: { amount: 250 },
    });

    expect(result.valid).toBe(true);
    expect(result.error).toBeUndefined();
    expect(result.steps.map((s) => s.nodeId)).toEqual([
      "trigger-1",
      "cond-1",
      "approval-1",
    ]);
    expect(result.steps[1].branch).toBe("true");
  });

  it("routes down the false branch when condition does not match", async () => {
    const result = await dryRunWorkflow({
      workflow: sampleWorkflow,
      userId: "00000000-0000-0000-0000-000000000001",
      triggerInput: { amount: 50 },
    });

    expect(result.valid).toBe(true);
    expect(result.steps.map((s) => s.nodeId)).toEqual([
      "trigger-1",
      "cond-1",
      "action-1",
    ]);
    expect(result.steps[1].branch).toBe("false");
    expect(result.steps[2].status).toBe("simulated");
  });
});
