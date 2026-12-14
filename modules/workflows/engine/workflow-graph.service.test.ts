import { describe, expect, it } from "vitest";

import type { WorkflowDefinition } from "@/modules/workflows/definitions/workflow.types";

import {
  getFirstWorkflowNode,
  getNextWorkflowNode,
  getOutgoingWorkflowEdges,
  getNextWorkflowNodeForBranch,
} from "./workflow-graph.service";

const workflow = {
  id: "workflow-1",
  name: "Customer Registration",
  version: 1,
  status: "published",
  nodes: [
    {
      id: "trigger-1",
      type: "trigger",
      name: "New Customer",
      config: {
        triggerType: "manual",
      },
    },
    {
      id: "agent-1",
      type: "ai_agent",
      name: "Analyze Customer",
      config: {
        instruction: "Analyze the customer",
        streamResponse: false,
      },
    },
    {
      id: "action-1",
      type: "action",
      name: "Create Task",
      config: {
        toolName: "task_creator",
        arguments: {},
      },
    },
  ],
  edges: [
    {
      id: "edge-1",
      source: "trigger-1",
      target: "agent-1",
    },
    {
      id: "edge-2",
      source: "agent-1",
      target: "action-1",
    },
  ],
  settings: {
    maxRetries: 2,
    failureStrategy: "stop",
  },
} as WorkflowDefinition;

describe("workflow-graph.service", () => {
  it("should identify the first workflow node", () => {
    expect(getFirstWorkflowNode(workflow).id).toBe("trigger-1");
  });

  it("should return outgoing edges for a node", () => {
    expect(
      getOutgoingWorkflowEdges(workflow, "trigger-1"),
    ).toHaveLength(1);
  });

  it("should return the next connected node", () => {
    expect(
      getNextWorkflowNode(workflow, "trigger-1")?.id,
    ).toBe("agent-1");
  });

  it("should return null when a node has no outgoing edges", () => {
    expect(
      getNextWorkflowNode(workflow, "action-1"),
    ).toBeNull();
  });

  it("should reject a node with multiple outgoing connections", () => {
    const branchingWorkflow = {
      ...workflow,
      edges: [
        ...workflow.edges,
        {
          id: "edge-3",
          source: "trigger-1",
          target: "action-1",
        },
      ],
    };

    expect(() =>
      getNextWorkflowNode(
        branchingWorkflow,
        "trigger-1",
      ),
    ).toThrow("multiple outgoing connections");
  });


  it("should route to the true branch", () => {
    const branchingWorkflow = {
      ...workflow,
      edges: [
        ...workflow.edges,
        {
          id: "edge-3",
          source: "condition-1",
          target: "action-1",
          sourceHandle: "true",
        },
        {
          id: "edge-4",
          source: "condition-1",
          target: "agent-1",
          sourceHandle: "false",
        },
      ],
      nodes: [
        ...workflow.nodes,
        {
          id: "condition-1",
          type: "condition",
          name: "Check Priority",
          config: {
            logic: "and",
            rules: [
              {
                id: "rule-1",
                field: "priority",
                operator: "equals",
                value: "high",
              },
            ],
          },
        },
      ],
    } as WorkflowDefinition;

    expect(
      getNextWorkflowNodeForBranch(
        branchingWorkflow,
        "condition-1",
        "true",
      )?.id,
    ).toBe("action-1");
  });

  it("should route to the false branch", () => {
    const branchingWorkflow = {
      ...workflow,
      edges: [
        ...workflow.edges,
        {
          id: "edge-3",
          source: "condition-1",
          target: "action-1",
          sourceHandle: "true",
        },
        {
          id: "edge-4",
          source: "condition-1",
          target: "agent-1",
          sourceHandle: "false",
        },
      ],
      nodes: [
        ...workflow.nodes,
        {
          id: "condition-1",
          type: "condition",
          name: "Check Priority",
          config: {
            logic: "and",
            rules: [
              {
                id: "rule-1",
                field: "priority",
                operator: "equals",
                value: "high",
              },
            ],
          },
        },
      ],
    } as WorkflowDefinition;

    expect(
      getNextWorkflowNodeForBranch(
        branchingWorkflow,
        "condition-1",
        "false",
      )?.id,
    ).toBe("agent-1");
  });

  it("should reject a missing branch connection", () => {
    const branchingWorkflow = {
      ...workflow,
      edges: [
        {
          id: "edge-3",
          source: "condition-1",
          target: "action-1",
          sourceHandle: "true",
        },
      ],
      nodes: [
        ...workflow.nodes,
        {
          id: "condition-1",
          type: "condition",
          name: "Check Priority",
          config: {
            logic: "and",
            rules: [
              {
                id: "rule-1",
                field: "priority",
                operator: "equals",
                value: "high",
              },
            ],
          },
        },
      ],
    } as WorkflowDefinition;

    expect(() =>
      getNextWorkflowNodeForBranch(
        branchingWorkflow,
        "condition-1",
        "false",
      ),
    ).toThrow('does not have a "false" branch connection');
  });

});