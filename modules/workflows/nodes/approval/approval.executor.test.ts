
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createToolApproval: vi.fn(),
  registerBusinessTools: vi.fn(),
  getTool: vi.fn(),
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

import { ApprovalNodeExecutor } from "./approval.executor";

type ApprovalWorkflowNode = Extract<WorkflowNode, { type: "approval" }>;

const executor = new ApprovalNodeExecutor();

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

const node: ApprovalWorkflowNode = {
  id: "approval-1",
  type: "approval",
  name: "Approve Task Creation",
  config: {
    title: "Approve task creation",
    description: "Review the task before creation.",
  },
};

const input = {
  userId,
  conversationId,
  threadId: "workflow-thread-1",
  toolCall: {
    id: "tool-call-1",
    name: "task_creator",
    arguments: {
      title: "Follow up with Rahul",
    },
  },
};

describe("ApprovalNodeExecutor", () => {
  beforeEach(() => {
    vi.clearAllMocks();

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
      tool_call_id: "tool-call-1",
      tool_name: "task_creator",
      status: "pending",
    });
  });

  it("identifies itself as an approval executor", () => {
    expect(executor.nodeType).toBe("approval");
  });

  it("creates an approval request without executing the tool", async () => {
    const result = await executor.execute(node, input, context);

    expect(result.status).toBe("awaiting_approval");

    expect(result.output).toEqual({
      approvalId,
      toolCallId: "tool-call-1",
      status: "pending",
    });

    expect(result.pendingApproval).toEqual({
      approvalId,
      toolCallId: "tool-call-1",
    });

    expect(mocks.registerBusinessTools).toHaveBeenCalledOnce();
    expect(mocks.createToolApproval).toHaveBeenCalledOnce();

    expect(mocks.createToolApproval).toHaveBeenCalledWith(
      input.toolCall,
      mocks.getTool.mock.results[0].value.metadata,
      {
        userId,
        conversationId,
        threadId: "workflow-thread-1",
      },
    );
  });

  it("uses the execution context thread ID when input has none", async () => {
    const result = await executor.execute(
      node,
      {
        userId,
        conversationId,
        toolCall: input.toolCall,
      },
      {
        ...context,
        threadId: "context-thread-1",
      },
    );

    expect(result.status).toBe("awaiting_approval");

    expect(mocks.createToolApproval).toHaveBeenCalledWith(
      input.toolCall,
      expect.any(Object),
      {
        userId,
        conversationId,
        threadId: "context-thread-1",
      },
    );
  });

  it("rejects tools that do not require approval", async () => {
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

    const result = await executor.execute(
      node,
      {
        ...input,
        toolCall: {
          ...input.toolCall,
          name: "customer_search",
        },
      },
      context,
    );

    expect(result.status).toBe("failed");
    expect(result.error?.code).toBe("TOOL_APPROVAL_NOT_REQUIRED");
    expect(mocks.createToolApproval).not.toHaveBeenCalled();
  });

  it("rejects invalid input", async () => {
    const result = await executor.execute(
      node,
      {
        ...input,
        userId: "invalid",
      },
      context,
    );

    expect(result.status).toBe("failed");
    expect(result.error?.code).toBe("INVALID_APPROVAL_INPUT");

    expect(mocks.registerBusinessTools).not.toHaveBeenCalled();
    expect(mocks.createToolApproval).not.toHaveBeenCalled();
  });

  it("handles unregistered tools", async () => {
    mocks.getTool.mockImplementation(() => {
      throw new Error('Tool "unknown_tool" is not registered.');
    });

    const result = await executor.execute(
      node,
      {
        ...input,
        toolCall: {
          ...input.toolCall,
          name: "unknown_tool",
        },
      },
      context,
    );

    expect(result.status).toBe("failed");
    expect(result.error?.code).toBe("APPROVAL_NODE_EXECUTION_FAILED");
  });

  it("handles approval creation failures", async () => {
    mocks.createToolApproval.mockRejectedValue(
      new Error("Database unavailable."),
    );

    const result = await executor.execute(node, input, context);

    expect(result.status).toBe("failed");
    expect(result.error?.code).toBe("APPROVAL_NODE_EXECUTION_FAILED");
    expect(result.error?.message).toBe("Database unavailable.");
  });
});
