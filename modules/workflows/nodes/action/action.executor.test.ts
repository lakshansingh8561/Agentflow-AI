
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  executeAgentTool: vi.fn(),
  createToolApproval: vi.fn(),
  registerBusinessTools: vi.fn(),
  getTool: vi.fn(),
}));

vi.mock("@/modules/agents/services/tool-execution.service", () => ({
  executeAgentTool: mocks.executeAgentTool,
}));

vi.mock("@/modules/agents/services/tool-approval.service", () => ({
  createToolApproval: mocks.createToolApproval,
}));

vi.mock("@/modules/agents/registry/register-business-tools", () => ({
  registerBusinessTools: mocks.registerBusinessTools,
}));

vi.mock("@/modules/agents/registry/tool-registry", () => ({
  toolRegistry: {
    get: mocks.getTool,
  },
}));

import type { WorkflowNode } from "@/modules/workflows/definitions/workflow.types";
import type { WorkflowExecutionContext } from "@/modules/workflows/execution/execution.context";

import { ActionNodeExecutor } from "./action.executor";

type ActionWorkflowNode = Extract<WorkflowNode, { type: "action" }>;

const executor = new ActionNodeExecutor();

const userId = "550e8400-e29b-41d4-a716-446655440000";
const conversationId = "550e8400-e29b-41d4-a716-446655440001";
const approvalId = "550e8400-e29b-41d4-a716-446655440002";

const context: WorkflowExecutionContext = {
  executionId: "execution-1",
  workflowId: "workflow-1",
  workflowVersion: 1,
  userId,
  conversationId,
  variables: {},
};

const node: ActionWorkflowNode = {
  id: "action-1",
  type: "action",
  name: "Search Customer",
  config: {
    toolName: "customer_search",
    arguments: { name: "Rahul" },
  },
};

const input = {
  userId,
  conversationId,
};

describe("ActionNodeExecutor", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.getTool.mockReturnValue({
      metadata: {
        name: "customer_search",
        description: "Search customers",
        category: "customer",
        tags: [],
        riskLevel: "low",
        requiredPermissions: ["customers:read"],
        requiresApproval: false,
      },
    });

    mocks.executeAgentTool.mockResolvedValue({
      toolCallId: "call-1",
      toolName: "customer_search",
      success: true,
      result: { customers: [] },
    });
  });

  it("identifies itself as an action executor", () => {
    expect(executor.nodeType).toBe("action");
  });

  it("executes a tool without approval", async () => {
    const result = await executor.execute(node, input, context);

    expect(result.status).toBe("completed");
    expect(result.output).toEqual({
      toolCallId: "call-1",
      toolName: "customer_search",
      success: true,
      result: { customers: [] },
    });

    expect(mocks.registerBusinessTools).toHaveBeenCalledOnce();
    expect(mocks.executeAgentTool).toHaveBeenCalledOnce();
    expect(mocks.createToolApproval).not.toHaveBeenCalled();
  });

  it("creates an approval request for tools requiring approval", async () => {
    mocks.getTool.mockReturnValue({
      metadata: {
        name: "task_creator",
        description: "Create a task",
        category: "task",
        tags: [],
        riskLevel: "medium",
        requiredPermissions: ["tasks:create"],
        requiresApproval: true,
      },
    });

    mocks.createToolApproval.mockResolvedValue({
      id: approvalId,
    });

    const approvalNode: ActionWorkflowNode = {
      ...node,
      config: {
        toolName: "task_creator",
        arguments: { title: "Follow up with Rahul" },
      },
    };

    const result = await executor.execute(
      approvalNode,
      input,
      context,
    );

    expect(result.status).toBe("awaiting_approval");
    expect(result.pendingApproval?.approvalId).toBe(approvalId);
    expect(result.pendingApproval?.toolCallId).toBeTruthy();

    expect(mocks.createToolApproval).toHaveBeenCalledOnce();
    expect(mocks.executeAgentTool).not.toHaveBeenCalled();
  });

  it("resumes an approved tool call using the original tool call ID", async () => {
    mocks.getTool.mockReturnValue({
      metadata: {
        name: "task_creator",
        description: "Create a task",
        category: "task",
        tags: [],
        riskLevel: "medium",
        requiredPermissions: ["tasks:create"],
        requiresApproval: true,
      },
    });

    mocks.executeAgentTool.mockResolvedValue({
      toolCallId: "original-call-id",
      toolName: "task_creator",
      success: true,
      result: { taskId: "task-1" },
    });

    const approvalNode: ActionWorkflowNode = {
      ...node,
      config: {
        toolName: "task_creator",
        arguments: { title: "Follow up with Rahul" },
      },
    };

    const result = await executor.execute(
      approvalNode,
      {
        ...input,
        approvalId,
        toolCallId: "original-call-id",
      },
      context,
    );

    expect(result.status).toBe("completed");

    const [toolCall, executionContext, options] =
      mocks.executeAgentTool.mock.calls[0];

    expect(toolCall).toEqual({
      id: "original-call-id",
      name: "task_creator",
      arguments: { title: "Follow up with Rahul" },
    });

    expect(executionContext).toEqual({
      userId,
      conversationId,
      threadId: undefined,
    });

    expect(options.approvalId).toBe(approvalId);
    expect(mocks.createToolApproval).not.toHaveBeenCalled();
  });

  it("rejects approval input when only one approval field is provided", async () => {
    const result = await executor.execute(
      node,
      {
        ...input,
        approvalId,
      },
      context,
    );

    expect(result.status).toBe("failed");
    expect(result.error?.code).toBe("INVALID_APPROVAL_RESUME");
    expect(mocks.executeAgentTool).not.toHaveBeenCalled();
  });

  it("handles an unregistered tool", async () => {
    mocks.getTool.mockImplementation(() => {
      throw new Error('Tool "unknown_tool" is not registered.');
    });

    const unknownNode: ActionWorkflowNode = {
      ...node,
      config: {
        toolName: "unknown_tool",
        arguments: {},
      },
    };

    const result = await executor.execute(
      unknownNode,
      input,
      context,
    );

    expect(result.status).toBe("failed");
    expect(result.error?.code).toBe("ACTION_NODE_EXECUTION_FAILED");
  });

  it("handles failed tool execution", async () => {
    mocks.executeAgentTool.mockResolvedValue({
      toolCallId: "call-1",
      toolName: "customer_search",
      success: false,
      error: "Permission denied.",
    });

    const result = await executor.execute(node, input, context);

    expect(result.status).toBe("failed");
    expect(result.error?.code).toBe("ACTION_TOOL_EXECUTION_FAILED");
    expect(result.error?.message).toBe("Permission denied.");
  });

  it("rejects invalid action input", async () => {
    const result = await executor.execute(
      node,
      {
        userId: "invalid",
        conversationId,
      },
      context,
    );

    expect(result.status).toBe("failed");
    expect(result.error?.code).toBe("INVALID_ACTION_INPUT");
    expect(mocks.executeAgentTool).not.toHaveBeenCalled();
  });
});
