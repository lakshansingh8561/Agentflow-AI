import { describe, expect, it } from "vitest";

import type { WorkflowDefinition } from "@/modules/workflows/definitions/workflow.types";
import { toReactFlowGraph, toWorkflowDefinition } from "./workflow-editor.adapter";

const baseWorkflow: WorkflowDefinition = {
  id: "wf-adapter-1",
  name: "Adapter Roundtrip",
  description: "Checks lossless conversion",
  version: 2,
  status: "published",
  settings: {
    failureStrategy: "stop",
    maxRetries: 2,
  },
  nodes: [
    {
      id: "trigger-1",
      name: "Start",
      type: "trigger",
      position: { x: 120, y: 80 },
      config: { triggerType: "manual" },
    },
    {
      id: "cond-1",
      name: "Branch",
      type: "condition",
      position: { x: 120, y: 240 },
      config: {
        logic: "and",
        rules: [
          {
            id: "r1",
            field: "priority",
            operator: "equals",
            value: "high",
          },
        ],
      },
      inputMapping: { priority: "{{trigger.priority}}" },
    },
    {
      id: "action-1",
      name: "Create Task",
      type: "action",
      position: { x: 40, y: 420 },
      config: {
        toolName: "task_creator",
        arguments: { title: "Urgent task" },
      },
      idempotent: true,
    },
  ],
  edges: [
    { id: "e1", source: "trigger-1", target: "cond-1" },
    { id: "e2", source: "cond-1", target: "action-1", sourceHandle: "true" },
  ],
};

describe("workflow-editor.adapter", () => {
  it("round-trips a WorkflowDefinition through React Flow state losslessly", () => {
    const graph = toReactFlowGraph(baseWorkflow);
    expect(graph.nodes).toHaveLength(3);
    expect(graph.edges).toHaveLength(2);
    expect(graph.edges[1].label).toBe("True");

    const rebuilt = toWorkflowDefinition(graph);
    expect(rebuilt).toEqual(baseWorkflow);
  });
});
