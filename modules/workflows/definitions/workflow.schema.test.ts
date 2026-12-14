import { describe, expect, it } from "vitest";

import { WorkflowDefinitionSchema } from "./workflow.schema";

const validWorkflow = {
  id: "customer-registration",
  name: "New Customer Registration",
  description: "Automates new customer registration.",
  version: 1,
  status: "draft" as const,

  nodes: [
    {
      id: "trigger-1",
      type: "trigger" as const,
      name: "New Customer Trigger",
      config: {
        triggerType: "event",
        eventName: "customer.created",
     },
      position: {
        x: 100,
        y: 100,
      },
    },
    {
      id: "agent-1",
      type: "ai_agent" as const,
      name: "Analyze Customer",
      config: {
        instruction: "Analyze the newly registered customer.",
      },
    },
    {
      id: "action-1",
      type: "action" as const,
      name: "Create Follow-up Task",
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
    executionTimeoutMs: 120000,
    maxRetries: 2,
    failureStrategy: "stop" as const,
  },
};

describe("WorkflowDefinitionSchema", () => {
  describe("valid workflow definitions", () => {
    it("should accept a valid workflow definition", () => {
      const result = WorkflowDefinitionSchema.safeParse(validWorkflow);

      expect(result.success).toBe(true);
    });

    it("should accept a draft workflow with empty nodes and edges", () => {
      const workflow = {
        ...validWorkflow,
        nodes: [],
        edges: [],
      };

      const result = WorkflowDefinitionSchema.safeParse(workflow);

      expect(result.success).toBe(true);
    });

    it("should accept all supported node types", () => {
      const nodeTypes = [
        "trigger",
        "ai_agent",
        "condition",
        "action",
        "approval",
      ] as const;

      const workflow = {
        ...validWorkflow,
        nodes: nodeTypes.map((type, index) => ({
            id: `node-${index}`,
            type,
            name: `Node ${index}`,
            config: {
                trigger: {
                triggerType: "manual",
                },
                ai_agent: {
                instruction: "Analyze customer data.",
                },
                condition: {
                rules: [
                    {
                    id: "rule-1",
                    field: "priority",
                    operator: "exists",
                    },
                ],
                },
                action: {
                toolName: "customer_search",
                arguments: {},
                },
                approval: {
                title: "Approve task",
                description: "Review task creation.",
                },
            }[type],
        })),
        edges: [],
      };

      const result = WorkflowDefinitionSchema.safeParse(workflow);

      expect(result.success).toBe(true);
    });

    it("should accept conditional connection handles", () => {
      const workflow = {
        ...validWorkflow,
        edges: [
          {
            id: "edge-1",
            source: "trigger-1",
            target: "agent-1",
            sourceHandle: "true",
            targetHandle: "input",
          },
        ],
      };

      const result = WorkflowDefinitionSchema.safeParse(workflow);

      expect(result.success).toBe(true);
    });
  });

  describe("workflow metadata validation", () => {
    it("should reject an empty workflow ID", () => {
      const workflow = {
        ...validWorkflow,
        id: "",
      };

      expect(
        WorkflowDefinitionSchema.safeParse(workflow).success,
      ).toBe(false);
    });

    it("should reject an empty workflow name", () => {
      const workflow = {
        ...validWorkflow,
        name: "   ",
      };

      expect(
        WorkflowDefinitionSchema.safeParse(workflow).success,
      ).toBe(false);
    });

    it("should reject an invalid workflow version", () => {
      const workflow = {
        ...validWorkflow,
        version: 0,
      };

      expect(
        WorkflowDefinitionSchema.safeParse(workflow).success,
      ).toBe(false);
    });

    it("should reject an unsupported workflow status", () => {
      const workflow = {
        ...validWorkflow,
        status: "running",
      };

      expect(
        WorkflowDefinitionSchema.safeParse(workflow).success,
      ).toBe(false);
    });
  });

  describe("node validation", () => {
    it("should reject unsupported node types", () => {
      const workflow = {
        ...validWorkflow,
        nodes: [
          {
            id: "node-1",
            type: "unknown",
            name: "Unknown Node",
            config: {},
          },
        ],
        edges: [],
      };

      expect(
        WorkflowDefinitionSchema.safeParse(workflow).success,
      ).toBe(false);
    });

    it("should reject duplicate node IDs", () => {
      const workflow = {
        ...validWorkflow,
        nodes: [
          ...validWorkflow.nodes,
          {
            ...validWorkflow.nodes[0],
            name: "Duplicate Trigger",
          },
        ],
      };

      expect(
        WorkflowDefinitionSchema.safeParse(workflow).success,
      ).toBe(false);
    });

    it("should reject nodes with missing configuration", () => {
      const workflow = {
        ...validWorkflow,
        nodes: [
          {
            id: "node-1",
            type: "trigger",
            name: "Trigger",
          },
        ],
        edges: [],
      };

      expect(
        WorkflowDefinitionSchema.safeParse(workflow).success,
      ).toBe(false);
    });

    it("should reject invalid node positions", () => {
      const workflow = {
        ...validWorkflow,
        nodes: [
          {
            ...validWorkflow.nodes[0],
            position: {
              x: Number.POSITIVE_INFINITY,
              y: 100,
            },
          },
        ],
        edges: [],
      };

      expect(
        WorkflowDefinitionSchema.safeParse(workflow).success,
      ).toBe(false);
    });
  });

  describe("edge validation", () => {
    it("should reject duplicate edge IDs", () => {
      const workflow = {
        ...validWorkflow,
        edges: [
          {
            id: "edge-1",
            source: "trigger-1",
            target: "agent-1",
          },
          {
            id: "edge-1",
            source: "agent-1",
            target: "action-1",
          },
        ],
      };

      expect(
        WorkflowDefinitionSchema.safeParse(workflow).success,
      ).toBe(false);
    });

    it("should reject connections with nonexistent source nodes", () => {
      const workflow = {
        ...validWorkflow,
        edges: [
          {
            id: "edge-1",
            source: "missing-node",
            target: "agent-1",
          },
        ],
      };

      expect(
        WorkflowDefinitionSchema.safeParse(workflow).success,
      ).toBe(false);
    });

    it("should reject connections with nonexistent target nodes", () => {
      const workflow = {
        ...validWorkflow,
        edges: [
          {
            id: "edge-1",
            source: "trigger-1",
            target: "missing-node",
          },
        ],
      };

      expect(
        WorkflowDefinitionSchema.safeParse(workflow).success,
      ).toBe(false);
    });

    it("should reject self-connections", () => {
      const workflow = {
        ...validWorkflow,
        edges: [
          {
            id: "edge-1",
            source: "trigger-1",
            target: "trigger-1",
          },
        ],
      };

      expect(
        WorkflowDefinitionSchema.safeParse(workflow).success,
      ).toBe(false);
    });

    it("should reject duplicate connections", () => {
      const workflow = {
        ...validWorkflow,
        edges: [
          {
            id: "edge-1",
            source: "trigger-1",
            target: "agent-1",
          },
          {
            id: "edge-2",
            source: "trigger-1",
            target: "agent-1",
          },
        ],
      };

      expect(
        WorkflowDefinitionSchema.safeParse(workflow).success,
      ).toBe(false);
    });
  });

  describe("workflow settings validation", () => {
    it("should reject negative execution timeouts", () => {
      const workflow = {
        ...validWorkflow,
        settings: {
          executionTimeoutMs: -1000,
        },
      };

      expect(
        WorkflowDefinitionSchema.safeParse(workflow).success,
      ).toBe(false);
    });

    it("should reject retry limits greater than 10", () => {
      const workflow = {
        ...validWorkflow,
        settings: {
          maxRetries: 11,
        },
      };

      expect(
        WorkflowDefinitionSchema.safeParse(workflow).success,
      ).toBe(false);
    });

    it("should reject unsupported failure strategies", () => {
      const workflow = {
        ...validWorkflow,
        settings: {
          failureStrategy: "ignore",
        },
      };

      expect(
        WorkflowDefinitionSchema.safeParse(workflow).success,
      ).toBe(false);
    });
  });
});