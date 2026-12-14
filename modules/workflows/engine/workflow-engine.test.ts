
import { describe, expect, it, vi } from "vitest";

import { WorkflowEngine } from "./workflow-engine";
import { NodeExecutorRegistry } from "./node-executor.registry";
import { initializeWorkflowExecution } from "./workflow-execution.service";

import type { WorkflowDefinition } from "@/modules/workflows/definitions/workflow.types";
import type { WorkflowExecutionContext } from "@/modules/workflows/execution/execution.context";
import type { WorkflowNodeExecutor } from "@/modules/workflows/execution/node-executor.types";

const userId = "550e8400-e29b-41d4-a716-446655440000";
const conversationId = "550e8400-e29b-41d4-a716-446655440001";


const { getToolApproval, resumeAgentExecution } = vi.hoisted(() => ({
  getToolApproval: vi.fn(),
  resumeAgentExecution: vi.fn(),
}));

vi.mock("@/modules/agents/services/tool-approval.service", () => ({
  getToolApproval,
}));

vi.mock("@/modules/agents/services/agent-graph.service", () => ({
  resumeAgentExecution,
}));

vi.mock("./default-node-executor.registry", () => ({
  createDefaultNodeExecutorRegistry: vi.fn(),
}));

const triggerInput = {
  payload: { customerId: "customer-123" },
  triggeredAt: "2026-12-07T10:00:00.000Z",
  source: "test",
};

const triggerNode = {
  id: "trigger-1",
  type: "trigger" as const,
  name: "Trigger",
  config: { triggerType: "manual" as const },
};

const actionNode = {
  id: "action-1",
  type: "action" as const,
  name: "Action",
  config: { toolName: "customer_search", arguments: {} },
};

const aiAgentNode = {
  id: "ai-agent-1",
  type: "ai_agent" as const,
  name: "AI Agent",
  config: {
    instruction: "Analyze the customer and prepare a response.",
    streamResponse: false,
  },
};

function createWorkflow(
  nodes: WorkflowDefinition["nodes"],
  edges: WorkflowDefinition["edges"] = [],
): WorkflowDefinition {
  return {
    id: "workflow-test",
    name: "Workflow Test",
    version: 1,
    status: "published",
    nodes,
    edges,
    settings: {
      maxRetries: 0,
      failureStrategy: "stop",
    },
  };
}

function createExecution(workflow: WorkflowDefinition) {
  const initialized = initializeWorkflowExecution({
    workflow,
    userId,
    conversationId,
  });

  return {
    state: initialized.state,
    context: initialized.context,
  };
}

function createExecutor(
  nodeType: WorkflowNodeExecutor["nodeType"],
  execute: WorkflowNodeExecutor["execute"],
): WorkflowNodeExecutor {
  return { nodeType, execute } as WorkflowNodeExecutor;
}

function createEngine(
  executors: WorkflowNodeExecutor[],
) {
  const registry = new NodeExecutorRegistry();

  for (const executor of executors) {
    registry.register(executor);
  }

  return new WorkflowEngine(registry);
}

describe("WorkflowEngine.start", () => {
  it("executes connected nodes sequentially and passes previous output", async () => {
    const workflow = createWorkflow(
      [triggerNode, actionNode],
      [
        {
          id: "edge-1",
          source: "trigger-1",
          target: "action-1",
        },
      ],
    );

    const triggerExecute = vi.fn(async () => ({
      status: "completed" as const,
      output: { customerId: "customer-123" },
    }));

    const actionExecute = vi.fn(async (_node, input) => ({
      status: "completed" as const,
      output: { received: input },
    }));

    const engine = createEngine([
      createExecutor("trigger", triggerExecute),
      createExecutor("action", actionExecute),
    ]);

    const execution = createExecution(workflow);

    const result = await engine.start({
      workflow,
      state: execution.state,
      context: execution.context,
      triggerInput,
    });

    expect(result.status).toBe("completed");
    expect(result.completedNodeIds).toEqual([
      "trigger-1",
      "action-1",
    ]);
    expect(triggerExecute).toHaveBeenCalledTimes(1);
    expect(actionExecute).toHaveBeenCalledTimes(1);
    expect(result.nodeOutputs["trigger-1"]).toEqual({
      customerId: "customer-123",
    });
  });

  it("completes a workflow containing only a trigger node", async () => {
    const workflow = createWorkflow([triggerNode]);

    const engine = createEngine([
      createExecutor("trigger", async () => ({
        status: "completed",
        output: { accepted: true },
      })),
    ]);

    const execution = createExecution(workflow);

    const result = await engine.start({
      workflow,
      state: execution.state,
      context: execution.context,
      triggerInput,
    });

    expect(result.status).toBe("completed");
    expect(result.nodeOutputs["trigger-1"]).toEqual({
      accepted: true,
    });
  });

  it("routes a condition through its true branch", async () => {
    const conditionNode = {
      id: "condition-1",
      type: "condition" as const,
      name: "Condition",
      config: {
        logic: "and" as const,
        rules: [
          {
            id: "rule-1",
            field: "customer.priority",
            operator: "equals" as const,
            value: "high",
          },
        ],
      },
    };

    const trueNode = {
      ...actionNode,
      id: "true-action",
      name: "True Action",
    };

    const falseNode = {
      ...actionNode,
      id: "false-action",
      name: "False Action",
    };

    const workflow = createWorkflow(
      [triggerNode, conditionNode, trueNode, falseNode],
      [
        { id: "edge-1", source: "trigger-1", target: "condition-1" },
        {
          id: "edge-2",
          source: "condition-1",
          target: "true-action",
          sourceHandle: "true",
        },
        {
          id: "edge-3",
          source: "condition-1",
          target: "false-action",
          sourceHandle: "false",
        },
      ],
    );

    const actionExecute = vi.fn(async (node: { id: string }) => ({
        status: "completed" as const,
        output: { executed: true, nodeId: node.id },
    }));

    const engine = createEngine([
      createExecutor("trigger", async () => ({
        status: "completed",
        output: {
          customer: { priority: "high" },
        },
      })),
      createExecutor("condition", async () => ({
        status: "completed",
        output: { matched: true },
        branch: "true" as const,
      })),
      createExecutor("action", actionExecute),
    ]);

    const execution = createExecution(workflow);

    const result = await engine.start({
      workflow,
      state: execution.state,
      context: execution.context,
      triggerInput,
    });

    expect(result.status).toBe("completed");
    expect(result.completedNodeIds).toContain("true-action");
    expect(result.completedNodeIds).not.toContain("false-action");
    expect(actionExecute).toHaveBeenCalledTimes(1);
    expect(actionExecute.mock.calls[0][0].id).toBe("true-action");
  });

  it("fails the workflow when a node returns a failure result", async () => {
    const workflow = createWorkflow([triggerNode]);

    const engine = createEngine([
      createExecutor("trigger", async () => ({
        status: "failed",
        error: {
          code: "TRIGGER_FAILED",
          message: "Trigger failed.",
          recoverable: false,
        },
      })),
    ]);

    const execution = createExecution(workflow);

    const result = await engine.start({
      workflow,
      state: execution.state,
      context: execution.context,
      triggerInput,
    });

    expect(result.status).toBe("failed");
    expect(result.errors[0].code).toBe("TRIGGER_FAILED");
    expect(result.errors[0].nodeId).toBe("trigger-1");
  });

  it("pauses execution when a node requests approval", async () => {
    const workflow = createWorkflow([actionNode]);

    const approvalId = "550e8400-e29b-41d4-a716-446655440002";

    const engine = createEngine([
      createExecutor("action", async () => ({
        status: "awaiting_approval",
        pendingApproval: {
          approvalId,
          toolCallId: "tool-call-123",
        },
      })),
    ]);

    const execution = createExecution(workflow);

    const result = await engine.start({
      workflow,
      state: execution.state,
      context: execution.context,
      triggerInput,
    });

    expect(result.status).toBe("awaiting_approval");
    expect(result.pendingApproval).toEqual({
      source: "action",
      approvalId,
      nodeId: "action-1",
      toolCallId: "tool-call-123",
    });
    expect(result.currentNodeId).toBe("action-1");
  });
});

describe("WorkflowEngine.resume", () => {
  const approvalId = "550e8400-e29b-41d4-a716-446655440002";
  const toolCallId = "tool-call-123";

  function mockApprovedApproval() {
    getToolApproval.mockResolvedValue({
      id: approvalId,
      tool_call_id: toolCallId,
      conversation_id: conversationId,
      thread_id: null,
      status: "approved",
      expires_at: new Date(Date.now() + 60_000),
    });
  }

  it("resumes an approved Approval node and continues to the Action node", async () => {
    const approvalNode = {
        id: "approval-1",
        type: "approval" as const,
        name: "Approve task",
        config: {
        title: "Approve task",
        description: "Approve task creation",
        },
    };

    const workflow = createWorkflow(
        [approvalNode, actionNode],
        [
        {
            id: "edge-1",
            source: "approval-1",
            target: "action-1",
        },
        ],
    );

    const approvalExecute = vi.fn(async () => ({
        status: "awaiting_approval" as const,
        output: {
        approvalId,
        toolCallId,
        status: "pending" as const,
        },
        pendingApproval: {
        approvalId,
        toolCallId,
        },
    }));

    const actionExecute = vi.fn(async (_node, input) => ({
        status: "completed" as const,
        output: { received: input },
    }));

    const engine = createEngine([
        createExecutor("approval", approvalExecute),
        createExecutor("action", actionExecute),
    ]);

    const execution = createExecution(workflow);
        execution.context.variables = {
    ...execution.context.variables,
    toolCall: {
        id: toolCallId,
        name: "task_creator",
        arguments: {
        title: "Follow up with customer",
        },
    },
    };

    const paused = await engine.start({
        workflow,
        state: execution.state,
        context: execution.context,
        triggerInput,
    });

    expect(paused.status).toBe("awaiting_approval");
    expect(paused.pendingApproval?.source).toBe("approval");

    mockApprovedApproval();

    const result = await engine.resume({
        workflow,
        state: paused,
        context: execution.context,
        approvalId,
    });

    expect(result.status).toBe("completed");
    expect(result.completedNodeIds).toEqual([
        "approval-1",
        "action-1",
    ]);

    expect(result.nodeOutputs["approval-1"]).toEqual({
        approvalId,
        toolCallId,
        status: "approved",
    });

    expect(actionExecute).toHaveBeenCalledTimes(1);
    expect(actionExecute.mock.calls[0][1]).toMatchObject({
        approvalId,
        toolCallId,
    });
    });

  it("resumes an approved Action node and continues downstream execution", async () => {
    const conditionNode = {
        id: "condition-1",
        type: "condition" as const,
        name: "Condition",
        config: {
        logic: "and" as const,
        rules: [
            {
            id: "rule-1",
            field: "success",
            operator: "equals" as const,
            value: true,
            },
        ],
        },
    };

    const workflow = createWorkflow(
        [actionNode, conditionNode],
        [
        {
            id: "edge-1",
            source: "action-1",
            target: "condition-1",
        },
        ],
    );

    const actionExecute = vi.fn()
        .mockResolvedValueOnce({
        status: "awaiting_approval",
        pendingApproval: { approvalId, toolCallId },
        })
        .mockResolvedValueOnce({
        status: "completed",
        output: { success: true },
        });

    const conditionExecute = vi.fn(async (_node, input) => ({
        status: "completed" as const,
        output: { received: input },
        branch: "true" as const,
    }));

    const engine = createEngine([
        createExecutor("action", actionExecute),
        createExecutor("condition", conditionExecute),
    ]);

    const execution = createExecution(workflow);

    const paused = await engine.start({
        workflow,
        state: execution.state,
        context: execution.context,
        triggerInput,
    });

    mockApprovedApproval();

    const result = await engine.resume({
        workflow,
        state: paused,
        context: execution.context,
        approvalId,
    });

    expect(result.status).toBe("completed");
    expect(result.completedNodeIds).toEqual([
        "action-1",
        "condition-1",
    ]);

    expect(result.nodeOutputs["action-1"]).toEqual({
        success: true,
    });

    expect(conditionExecute).toHaveBeenCalledTimes(1);
    expect(conditionExecute.mock.calls[0][1]).toMatchObject({
        data: {
        previous: { success: true },
        },
    });

    expect(actionExecute).toHaveBeenCalledTimes(2);
    expect(actionExecute.mock.calls[1][1]).toMatchObject({
        approvalId,
        toolCallId,
    });
    });

   it("resumes an approved AI Agent node and continues downstream execution", async () => {
    const workflow = createWorkflow(
        [aiAgentNode, actionNode],
        [
        {
            id: "edge-1",
            source: "ai-agent-1",
            target: "action-1",
        },
        ],
    );

    const agentExecute = vi.fn(async () => ({
        status: "awaiting_approval" as const,
        pendingApproval: {
        approvalId,
        toolCallId,
        threadId: "agent-thread-123",
        },
    }));

    const actionExecute = vi.fn(async (_node, input) => ({
        status: "completed" as const,
        output: { received: input },
    }));

    const engine = createEngine([
        createExecutor("ai_agent", agentExecute),
        createExecutor("action", actionExecute),
    ]);

    const execution = createExecution(workflow);

    const paused = await engine.start({
        workflow,
        state: execution.state,
        context: execution.context,
        triggerInput,
    });

    expect(paused.status).toBe("awaiting_approval");
    expect(paused.pendingApproval).toMatchObject({
        source: "ai_agent",
        approvalId,
        nodeId: "ai-agent-1",
        toolCallId,
        threadId: "agent-thread-123",
    });

    getToolApproval.mockResolvedValue({
        id: approvalId,
        tool_call_id: toolCallId,
        conversation_id: conversationId,
        thread_id: "agent-thread-123",
        status: "approved",
        expires_at: new Date(Date.now() + 60_000),
    });

    resumeAgentExecution.mockResolvedValue({
        userId,
        conversationId,
        userInstruction: "Analyze the customer.",
        objective: null,
        plan: null,
        currentStep: 0,
        completedStepIds: [],
        toolCalls: [],
        plannedToolExecutions: [],
        pendingToolCall: null,
        pendingApprovalId: null,
        toolResults: [],
        errors: [],
        status: "completed",
        finalResponse: "Customer analysis completed.",
    });

    const result = await engine.resume({
        workflow,
        state: paused,
        context: execution.context,
        approvalId,
    });

    expect(resumeAgentExecution).toHaveBeenCalledWith(
        "agent-thread-123",
        approvalId,
        true,
    );

    expect(result.status).toBe("completed");
    expect(result.completedNodeIds).toEqual([
        "ai-agent-1",
        "action-1",
    ]);

    expect(result.nodeOutputs["ai-agent-1"]).toEqual({
        finalResponse: "Customer analysis completed.",
        status: "completed",
        threadId: "agent-thread-123",
    });

    expect(actionExecute).toHaveBeenCalledTimes(1);
    });

    it("pauses again when the resumed AI Agent requests another approval", async () => {
  const workflow = createWorkflow([aiAgentNode]);

  const secondApprovalId = "550e8400-e29b-41d4-a716-446655440004";
  const secondToolCallId = "tool-call-456";

  const engine = createEngine([
    createExecutor("ai_agent", async () => ({
      status: "awaiting_approval",
      pendingApproval: {
        approvalId,
        toolCallId,
        threadId: "agent-thread-123",
      },
    })),
  ]);

  const execution = createExecution(workflow);

  const paused = await engine.start({
    workflow,
    state: execution.state,
    context: execution.context,
    triggerInput,
  });

  getToolApproval.mockResolvedValue({
    id: approvalId,
    tool_call_id: toolCallId,
    conversation_id: conversationId,
    thread_id: "agent-thread-123",
    status: "approved",
    expires_at: new Date(Date.now() + 60_000),
  });

  resumeAgentExecution.mockResolvedValue({
    userId,
    conversationId,
    userInstruction: "Analyze the customer.",
    objective: null,
    plan: null,
    currentStep: 0,
    completedStepIds: [],
    toolCalls: [],
    plannedToolExecutions: [],
    pendingToolCall: {
      id: secondToolCallId,
      name: "task_creator",
      arguments: { title: "Create follow-up task" },
    },
    pendingApprovalId: secondApprovalId,
    toolResults: [],
    errors: [],
    status: "awaiting_approval",
    finalResponse: "",
  });

  const result = await engine.resume({
    workflow,
    state: paused,
    context: execution.context,
    approvalId,
  });

  expect(result.status).toBe("awaiting_approval");
  expect(result.pendingApproval).toEqual({
    source: "ai_agent",
    approvalId: secondApprovalId,
    nodeId: "ai-agent-1",
    toolCallId: secondToolCallId,
    threadId: "agent-thread-123",
  });

  expect(result.nodeExecutions[0].status).toBe("awaiting_approval");
  expect(result.nodeExecutions[0].attempts).toBe(2);
  expect(result.completedNodeIds).not.toContain("ai-agent-1");

  expect(resumeAgentExecution).toHaveBeenCalledWith(
    "agent-thread-123",
    approvalId,
    true,
  );
});
        
  it("rejects an approval that is still pending", async () => {
    const workflow = createWorkflow([actionNode]);

    const engine = createEngine([
      createExecutor("action", async () => ({
        status: "awaiting_approval",
        pendingApproval: { approvalId, toolCallId },
      })),
    ]);

    const execution = createExecution(workflow);

    const paused = await engine.start({
      workflow,
      state: execution.state,
      context: execution.context,
      triggerInput,
    });

    getToolApproval.mockResolvedValue({
      id: approvalId,
      tool_call_id: toolCallId,
      conversation_id: conversationId,
      thread_id: null,
      status: "pending",
      expires_at: new Date(Date.now() + 60_000),
    });

    await expect(
      engine.resume({
        workflow,
        state: paused,
        context: execution.context,
        approvalId,
      }),
    ).rejects.toThrow("The approval is not approved or is no longer valid.");
  });

  it("rejects a mismatched approval ID", async () => {
    getToolApproval.mockClear();
    const workflow = createWorkflow([actionNode]);

    const engine = createEngine([
      createExecutor("action", async () => ({
        status: "awaiting_approval",
        pendingApproval: { approvalId, toolCallId },
      })),
    ]);

    const execution = createExecution(workflow);

    const paused = await engine.start({
      workflow,
      state: execution.state,
      context: execution.context,
      triggerInput,
    });

    await expect(
      engine.resume({
        workflow,
        state: paused,
        context: execution.context,
        approvalId: "550e8400-e29b-41d4-a716-446655440003",
      }),
    ).rejects.toThrow("No matching pending workflow approval was found.");

    expect(getToolApproval).not.toHaveBeenCalled();
  });
});
