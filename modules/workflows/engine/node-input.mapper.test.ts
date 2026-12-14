
import { describe, expect, it } from "vitest";

import type {
  WorkflowDefinition,
  WorkflowNode,
} from "@/modules/workflows/definitions/workflow.types";
import type { WorkflowExecutionContext } from "@/modules/workflows/execution/execution.context";
import type { WorkflowExecutionState } from "@/modules/workflows/execution/execution.types";

import {
  mapWorkflowNodeInput,
  mapWorkflowNodeOutput,
} from "./node-input.mapper";

const triggerNode = {
  id: "trigger-1",
  type: "trigger",
  name: "Manual Trigger",
  config: {
    triggerType: "manual",
  },
} satisfies WorkflowNode;

const aiAgentNode = {
  id: "agent-1",
  type: "ai_agent",
  name: "Analyze Customer",
  config: {
    instruction: "Analyze the customer.",
    streamResponse: false,
  },
} satisfies WorkflowNode;

const conditionNode = {
  id: "condition-1",
  type: "condition",
  name: "Check Priority",
  config: {
    logic: "and",
    rules: [
      {
        id: "rule-1",
        field: "previous.priority",
        operator: "equals",
        value: "high",
      },
    ],
  },
} satisfies WorkflowNode;

const actionNode = {
  id: "action-1",
  type: "action",
  name: "Create Task",
  config: {
    toolName: "task_creator",
    arguments: {
      title: "Follow up",
    },
  },
} satisfies WorkflowNode;

const approvalNode = {
  id: "approval-1",
  type: "approval",
  name: "Request Approval",
  config: {
    title: "Approve task",
    description: "Please approve task creation.",
  },
} satisfies WorkflowNode;

const workflow: WorkflowDefinition = {
  id: "workflow-1",
  name: "Customer Registration",
  version: 1,
  status: "published",
  nodes: [
    triggerNode,
    aiAgentNode,
    conditionNode,
    actionNode,
    approvalNode,
  ],
  edges: [],
  settings: {},
};

const context: WorkflowExecutionContext = {
  executionId: "execution-1",
  workflowId: "workflow-1",
  workflowVersion: 1,
  userId: "550e8400-e29b-41d4-a716-446655440000",
  conversationId: "550e8400-e29b-41d4-a716-446655440001",
  variables: {
    customerId: "customer-123",
  },
};

const state: WorkflowExecutionState = {
  executionId: "execution-1",
  workflowId: "workflow-1",
  workflowVersion: 1,
  userId: context.userId,
  status: "running",
  currentNodeId: null,
  completedNodeIds: [],
  nodeOutputs: {},
  nodeExecutions: [],
  pendingApproval: null,
  errors: [],
  startedAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  completedAt: null,
};

describe("mapWorkflowNodeInput", () => {
  it("passes trigger input through unchanged", () => {
    const triggerInput = {
      payload: { customerId: "customer-123" },
      triggeredAt: "2026-12-07T10:00:00.000Z",
      source: "manual",
    };

    const result = mapWorkflowNodeInput({
      workflow,
      node: triggerNode,
      context,
      state,
      triggerInput,
    });

    expect(result).toEqual(triggerInput);
  });

  it("throws when trigger input is missing", () => {
    expect(() =>
      mapWorkflowNodeInput({
        workflow,
        node: triggerNode,
        context,
        state,
      }),
    ).toThrow("Trigger input is required");
  });

  it("maps context and previous output into AI Agent input", () => {
    const previousOutput = {
      customerId: "customer-123",
      priority: "high",
    };

    const result = mapWorkflowNodeInput({
      workflow,
      node: aiAgentNode,
      context,
      state: {
        ...state,
        nodeOutputs: {
          "trigger-1": previousOutput,
        },
      },
      previousNodeId: "trigger-1",
    });

    expect(result).toEqual({
      userId: context.userId,
      conversationId: context.conversationId,
      threadId: "execution-1:agent-1",
      variables: {
        customerId: "customer-123",
        nodes: {
          "trigger-1": previousOutput,
        },
        previous: previousOutput,
      },
    });
  });

  it("uses the existing thread ID for AI Agent input", () => {
    const result = mapWorkflowNodeInput({
      workflow,
      node: aiAgentNode,
      context: {
        ...context,
        threadId: "existing-thread",
      },
      state,
    });

    expect(result).toMatchObject({
      threadId: "existing-thread",
    });
  });

  it("maps execution data into Condition input", () => {
    const previousOutput = {
      priority: "high",
    };

    const result = mapWorkflowNodeInput({
      workflow,
      node: conditionNode,
      context,
      state: {
        ...state,
        nodeOutputs: {
          "agent-1": previousOutput,
        },
      },
      previousNodeId: "agent-1",
    });

    expect(result).toEqual({
      data: {
        variables: context.variables,
        nodes: {
          "agent-1": previousOutput,
        },
        previous: previousOutput,
      },
    });
  });

  it("maps user and conversation context into Action input", () => {
    const result = mapWorkflowNodeInput({
      workflow,
      node: actionNode,
      context,
      state,
    });

    expect(result).toEqual({
      userId: context.userId,
      conversationId: context.conversationId,
    });
  });

  it("maps approved tool details into Action input", () => {
    const previousOutput = {
      approvalId: "550e8400-e29b-41d4-a716-446655440002",
      toolCallId: "tool-call-123",
      status: "approved",
    };

    const result = mapWorkflowNodeInput({
      workflow,
      node: actionNode,
      context,
      state: {
        ...state,
        nodeOutputs: {
          "approval-1": previousOutput,
        },
      },
      previousNodeId: "approval-1",
    });

    expect(result).toEqual({
      userId: context.userId,
      conversationId: context.conversationId,
      approvalId: previousOutput.approvalId,
      toolCallId: previousOutput.toolCallId,
    });
  });

  it("maps a previous tool call into Approval input", () => {
    const toolCall = {
      id: "tool-call-123",
      name: "task_creator",
      arguments: {
        title: "Follow up",
      },
    };

    const result = mapWorkflowNodeInput({
      workflow,
      node: approvalNode,
      context,
      state: {
        ...state,
        nodeOutputs: {
          "agent-1": {
            toolCall,
          },
        },
      },
      previousNodeId: "agent-1",
    });

    expect(result).toEqual({
      userId: context.userId,
      conversationId: context.conversationId,
      toolCall,
    });
  });

  it("uses workflow variables when no previous tool call exists", () => {
    const toolCall = {
      id: "tool-call-456",
      name: "task_creator",
      arguments: {
        title: "Follow up",
      },
    };

    const result = mapWorkflowNodeInput({
      workflow,
      node: approvalNode,
      context: {
        ...context,
        variables: {
          toolCall,
        },
      },
      state,
    });

    expect(result).toEqual({
      userId: context.userId,
      conversationId: context.conversationId,
      toolCall,
    });
  });

  it("throws when Approval input has no tool call", () => {
    expect(() =>
      mapWorkflowNodeInput({
        workflow,
        node: approvalNode,
        context,
        state,
      }),
    ).toThrow("Approval node requires a toolCall");
  });
});

describe("mapWorkflowNodeOutput", () => {
  it("maps fields from the raw executor output", () => {
    const node = {
      ...actionNode,
      outputMapping: {
        customerId: "{{output.customer.id}}",
        customerName: "{{output.customer.name}}",
      },
    } satisfies WorkflowNode;

    const result = mapWorkflowNodeOutput({
      workflow,
      node,
      context,
      state,
      output: {
        customer: {
          id: "customer-123",
          name: "John",
          email: "john@example.com",
        },
      },
    });

    expect(result).toEqual({
      customerId: "customer-123",
      customerName: "John",
    });
  });

  it("resolves nested output mapping objects and arrays", () => {
    const node = {
      ...actionNode,
      outputMapping: {
        customer: {
          id: "{{output.customer.id}}",
          contact: {
            email: "{{output.customer.email}}",
          },
        },
        tags: [
          "{{output.customer.category}}",
          "registered",
        ],
      },
    } satisfies WorkflowNode;

    const result = mapWorkflowNodeOutput({
      workflow,
      node,
      context,
      state,
      output: {
        customer: {
          id: "customer-123",
          email: "john@example.com",
          category: "priority",
        },
      },
    });

    expect(result).toEqual({
      customer: {
        id: "customer-123",
        contact: {
          email: "john@example.com",
        },
      },
      tags: ["priority", "registered"],
    });
  });

  it("supports workflow variables in output mapping", () => {
    const node = {
      ...actionNode,
      outputMapping: {
        customerId: "{{variables.customerId}}",
      },
    } satisfies WorkflowNode;

    const result = mapWorkflowNodeOutput({
      workflow,
      node,
      context,
      state,
      output: {},
    });

    expect(result).toEqual({
      customerId: "customer-123",
    });
  });

  it("supports previous node output references", () => {
    const node = {
      ...actionNode,
      outputMapping: {
        priority: "{{previous.priority}}",
      },
    } satisfies WorkflowNode;

    const previousOutput = {
      priority: "high",
    };

    const result = mapWorkflowNodeOutput({
      workflow,
      node,
      context,
      state: {
        ...state,
        nodeOutputs: {
          "agent-1": previousOutput,
        },
      },
      previousNodeId: "agent-1",
      output: {
        success: true,
      },
    });

    expect(result).toEqual({
      priority: "high",
    });
  });

  it("supports references to outputs from other nodes", () => {
    const node = {
      ...actionNode,
      outputMapping: {
        agentResponse: "{{nodes.agent-1.finalResponse}}",
      },
    } satisfies WorkflowNode;

    const result = mapWorkflowNodeOutput({
      workflow,
      node,
      context,
      state: {
        ...state,
        nodeOutputs: {
          "agent-1": {
            finalResponse: "Customer is high priority.",
          },
        },
      },
      output: {},
    });

    expect(result).toEqual({
      agentResponse: "Customer is high priority.",
    });
  });

  it("supports trigger payload references", () => {
    const node = {
      ...actionNode,
      outputMapping: {
        customerName: "{{trigger.customer.name}}",
      },
    } satisfies WorkflowNode;

    const result = mapWorkflowNodeOutput({
      workflow,
      node,
      context,
      state: {
        ...state,
        nodeOutputs: {
          "trigger-1": {
            customer: {
              name: "John",
            },
          },
        },
      },
      output: {},
    });

    expect(result).toEqual({
      customerName: "John",
    });
  });

  it("preserves the original output when no output mapping exists", () => {
    const output = {
      success: true,
      customerId: "customer-123",
    };

    const result = mapWorkflowNodeOutput({
      workflow,
      node: actionNode,
      context,
      state,
      output,
    });

    expect(result).toBe(output);
  });

  it("throws when an output mapping reference cannot be resolved", () => {
    const node = {
      ...actionNode,
      outputMapping: {
        customerName: "{{output.customer.name}}",
      },
    } satisfies WorkflowNode;

    expect(() =>
      mapWorkflowNodeOutput({
        workflow,
        node,
        context,
        state,
        output: {},
      }),
    ).toThrow('Workflow mapping reference "output.customer.name" could not be resolved.');
  });

  it("throws when an output mapping uses an unsupported source", () => {
    const node = {
      ...actionNode,
      outputMapping: {
        customerName: "{{unknown.customerName}}",
      },
    } satisfies WorkflowNode;

    expect(() =>
      mapWorkflowNodeOutput({
        workflow,
        node,
        context,
        state,
        output: {},
      }),
    ).toThrow('Unsupported workflow mapping source "unknown".');
  });
});
