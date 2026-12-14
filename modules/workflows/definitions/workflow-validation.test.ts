import { describe, expect, it } from "vitest";

import { validateWorkflowDefinition } from "./workflow-validation";
import type { WorkflowDefinition } from "./workflow.types";

function createValidWorkflow(): WorkflowDefinition {
  return {
    id: "wf-1",
    name: "Test Workflow",
    version: 1,
    status: "draft",
    settings: {},
    nodes: [
      {
        id: "trigger-1",
        name: "Manual Trigger",
        type: "trigger",
        position: { x: 100, y: 100 },
        config: { triggerType: "manual" },
      },
      {
        id: "cond-1",
        name: "VIP Check",
        type: "condition",
        position: { x: 100, y: 260 },
        config: {
          logic: "and",
          rules: [
            {
              id: "r1",
              field: "tier",
              operator: "equals",
              value: "vip",
            },
          ],
        },
        inputMapping: {
          data: "{{trigger}}",
        },
      },
      {
        id: "action-1",
        name: "Create Task",
        type: "action",
        position: { x: 0, y: 440 },
        config: {
          toolName: "task_creator",
          arguments: { title: "Follow up VIP" },
        },
      },
      {
        id: "agent-1",
        name: "Draft Reply",
        type: "ai_agent",
        position: { x: 260, y: 440 },
        config: {
          instruction: "Draft a friendly reply",
          streamResponse: false,
        },
      },
    ],
    edges: [
      { id: "e1", source: "trigger-1", target: "cond-1" },
      {
        id: "e2",
        source: "cond-1",
        target: "action-1",
        sourceHandle: "true",
      },
      {
        id: "e3",
        source: "cond-1",
        target: "agent-1",
        sourceHandle: "false",
      },
    ],
  };
}

describe("validateWorkflowDefinition", () => {
  it("accepts a valid branching workflow", () => {
    const result = validateWorkflowDefinition(createValidWorkflow());
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it("rejects empty workflows", () => {
    const wf = createValidWorkflow();
    wf.nodes = [];
    wf.edges = [];

    const result = validateWorkflowDefinition(wf);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "EMPTY_WORKFLOW")).toBe(true);
  });

  it("rejects cycles", () => {
    const wf = createValidWorkflow();
    wf.edges.push({ id: "e-cycle", source: "action-1", target: "cond-1" });

    const result = validateWorkflowDefinition(wf);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "CYCLE_DETECTED")).toBe(true);
  });

  it("rejects multiple outgoing edges on non-condition nodes", () => {
    const wf = createValidWorkflow();
    wf.edges.push({ id: "e-extra", source: "trigger-1", target: "agent-1" });

    const result = validateWorkflowDefinition(wf);
    expect(result.valid).toBe(false);
    expect(
      result.errors.some((e) => e.code === "MULTIPLE_OUTGOING_EDGES"),
    ).toBe(true);
  });

  it("rejects invalid condition source handles", () => {
    const wf = createValidWorkflow();
    wf.edges[1] = {
      id: "e2",
      source: "cond-1",
      target: "action-1",
      sourceHandle: "maybe",
    };

    const result = validateWorkflowDefinition(wf);
    expect(result.valid).toBe(false);
    expect(
      result.errors.some((e) => e.code === "INVALID_CONDITION_HANDLE"),
    ).toBe(true);
  });

  it("flags disconnected non-trigger nodes", () => {
    const wf = createValidWorkflow();
    wf.nodes.push({
      id: "orphan-1",
      name: "Orphan Approval",
      type: "approval",
      config: { title: "Approve", description: "Please approve" },
    });

    const result = validateWorkflowDefinition(wf);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "DISCONNECTED_NODE")).toBe(
      true,
    );
  });
});
