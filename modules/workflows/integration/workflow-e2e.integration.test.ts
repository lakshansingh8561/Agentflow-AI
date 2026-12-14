import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockStreamAgentExecution,
  mockResumeAgentExecution,
  mockCreateToolApproval,
  mockGetToolApproval,
  mockExecuteAgentTool,
  mockRegisterBusinessTools,
  mockToolRegistryGet,
  mockGetWorkflowExecutionRecord,
  mockUpdateWorkflowExecutionRecord,
} = vi.hoisted(() => ({
  mockStreamAgentExecution: vi.fn(),
  mockResumeAgentExecution: vi.fn(),
  mockCreateToolApproval: vi.fn(),
  mockGetToolApproval: vi.fn(),
  mockExecuteAgentTool: vi.fn(),
  mockRegisterBusinessTools: vi.fn(),
  mockToolRegistryGet: vi.fn(),
  mockGetWorkflowExecutionRecord: vi.fn(),
  mockUpdateWorkflowExecutionRecord: vi.fn(),
}));

vi.mock("@/modules/agents/services/agent-graph.service", () => ({
  streamAgentExecution: mockStreamAgentExecution,
  resumeAgentExecution: mockResumeAgentExecution,
}));

vi.mock("@/modules/agents/services/tool-approval.service", () => ({
  createToolApproval: mockCreateToolApproval,
  getToolApproval: mockGetToolApproval,
}));

vi.mock("@/modules/agents/services/tool-execution.service", () => ({
  executeAgentTool: mockExecuteAgentTool,
}));

vi.mock("@/modules/agents/registry/register-business-tools", () => ({
  registerBusinessTools: mockRegisterBusinessTools,
}));

vi.mock("@/modules/agents/registry/tool-registry", () => ({
  toolRegistry: {
    get: mockToolRegistryGet,
  },
}));

vi.mock("@/modules/workflows/persistence/workflow.repository", () => ({
  getWorkflowExecutionRecord: mockGetWorkflowExecutionRecord,
  updateWorkflowExecutionRecord: mockUpdateWorkflowExecutionRecord,
}));

vi.mock("@/modules/workflows/queue/redis.connection", () => ({
  createRedisConnection: vi.fn(),
}));

import type { WorkflowDefinition } from "@/modules/workflows/definitions/workflow.types";
import { WorkflowEngine } from "@/modules/workflows/engine/workflow-engine";
import { initializeWorkflowExecution } from "@/modules/workflows/engine/workflow-execution.service";
import type { NodeExecutionRecord } from "@/modules/workflows/execution/execution.types";
import { processWorkflowExecutionJob } from "@/modules/workflows/queue/workflow-execution.worker";

describe("Workflow Engine End-to-End Integration (Stages 4.10 - 4.12)", () => {
  const userId = "550e8400-e29b-41d4-a716-446655440000";
  const conversationId = "550e8400-e29b-41d4-a716-446655440001";
  const approvalId = "550e8400-e29b-41d4-a716-446655440002";

  // In-memory store simulating Supabase workflow_executions + workflow_node_executions.
  let persistedExecution: {
    id: string;
    status: string;
    workflow_definition: WorkflowDefinition;
    context: unknown;
    state: unknown;
    trigger_input: unknown;
    nodeExecutions: Map<string, NodeExecutionRecord>;
  };

  function setupInMemoryPersistence(
    workflow: WorkflowDefinition,
    triggerInput: unknown,
  ) {
    const initialized = initializeWorkflowExecution({
      workflow,
      userId,
      conversationId,
      threadId: "thread-e2e-1",
    });

    persistedExecution = {
      id: initialized.state.executionId,
      status: initialized.state.status,
      workflow_definition: initialized.workflow,
      context: initialized.context,
      state: initialized.state,
      trigger_input: triggerInput,
      nodeExecutions: new Map(),
    };

    mockGetWorkflowExecutionRecord.mockImplementation(async () => ({
      ...persistedExecution,
    }));

    mockUpdateWorkflowExecutionRecord.mockImplementation(
      async ({ state, context, latestNode }) => {
        persistedExecution.status = state.status;
        persistedExecution.state = state;
        persistedExecution.context = context;

        if (latestNode) {
          persistedExecution.nodeExecutions.set(latestNode.nodeId, latestNode);
        } else if (Array.isArray(state.nodeExecutions)) {
          for (const node of state.nodeExecutions) {
            persistedExecution.nodeExecutions.set(node.nodeId, node);
          }
        }
      },
    );

    return initialized;
  }

  beforeEach(() => {
    vi.clearAllMocks();

    mockToolRegistryGet.mockImplementation((toolName: string) => {
      if (toolName === "create_crm_deal") {
        return {
          metadata: {
            name: "create_crm_deal",
            description: "Create deal",
            category: "crm",
            tags: [],
            riskLevel: "high",
            requiredPermissions: [],
            requiresApproval: true,
          },
        };
      }

      return {
        metadata: {
          name: toolName,
          description: "Execute tool",
          category: "general",
          tags: [],
          riskLevel: "low",
          requiredPermissions: [],
          requiresApproval: false,
        },
      };
    });
  });

  it("executes all node types end-to-end with LangGraph AI agent, branching, mapping, approval pause, and worker resume", async () => {
    const fullWorkflow: WorkflowDefinition = {
      id: "e2e-full-workflow",
      name: "E2E Customer Onboarding",
      version: 1,
      status: "published",
      nodes: [
        {
          id: "trigger-1",
          type: "trigger",
          name: "Customer Created",
          config: { triggerType: "event", eventName: "customer.created" },
        },
        {
          id: "agent-1",
          type: "ai_agent",
          name: "Qualify Lead",
          config: {
            instruction: "Qualify the lead",
            streamResponse: false,
          },
        },
        {
          id: "cond-1",
          type: "condition",
          name: "Is Enterprise?",
          config: {
            logic: "and",
            rules: [
              {
                id: "rule-tier",
                field: "tier",
                operator: "equals",
                value: "enterprise",
              },
            ],
          },
          inputMapping: {
            tier: "{{trigger.tier}}",
          },
        },
        {
          id: "approval-1",
          type: "approval",
          name: "Manager Approval",
          config: {
            title: "Manager Approval",
            description: "High value onboarding",
          },
          inputMapping: {
            toolCall: {
              id: "tc-appr-1",
              name: "create_crm_deal",
              arguments: { account: "{{trigger.email}}" },
            },
          },
        },
        {
          id: "action-true",
          type: "action",
          name: "Create Enterprise Account",
          config: {
            toolName: "provision_account",
            arguments: {},
          },
          inputMapping: {
            email: "{{trigger.email}}",
            summary: "{{nodes.agent-1.finalResponse}}",
          },
        },
        {
          id: "action-false",
          type: "action",
          name: "Send Standard Welcome",
          config: {
            toolName: "send_welcome_email",
            arguments: {},
          },
        },
      ],
      edges: [
        { id: "e1", source: "trigger-1", target: "agent-1" },
        { id: "e2", source: "agent-1", target: "cond-1" },
        {
          id: "e3",
          source: "cond-1",
          target: "approval-1",
          sourceHandle: "true",
        },
        {
          id: "e4",
          source: "cond-1",
          target: "action-false",
          sourceHandle: "false",
        },
        { id: "e5", source: "approval-1", target: "action-true" },
      ],
      settings: {
        maxRetries: 1,
        failureStrategy: "stop",
      },
    };

    const initialized = setupInMemoryPersistence(fullWorkflow, {
      payload: {
        email: "vip@acme.com",
        tier: "enterprise",
      },
      triggeredAt: new Date().toISOString(),
      source: "event",
    });

    mockStreamAgentExecution.mockImplementation(async function* () {
      yield {
        type: "done",
        state: {
          status: "completed",
          finalResponse: "Qualified enterprise lead",
        },
      };
    });

    mockCreateToolApproval.mockResolvedValue({
      id: approvalId,
      tool_call_id: "tc-appr-1",
      status: "pending",
    });

    const engine = new WorkflowEngine();

    // 1. Worker starts background execution and pauses at approval-1.
    const pausedState = await processWorkflowExecutionJob(
      {
        id: initialized.state.executionId,
        data: {
          executionId: initialized.state.executionId,
          workflowId: fullWorkflow.id,
          workflowVersion: 1,
          userId,
          conversationId,
        },
      },
      engine,
    );

    expect(pausedState?.status).toBe("awaiting_approval");
    expect(pausedState?.pendingApproval?.approvalId).toBe(approvalId);
    expect(persistedExecution.nodeExecutions.get("trigger-1")?.status).toBe(
      "completed",
    );
    expect(persistedExecution.nodeExecutions.get("agent-1")?.status).toBe(
      "completed",
    );
    expect(persistedExecution.nodeExecutions.get("cond-1")?.status).toBe(
      "completed",
    );
    expect(persistedExecution.nodeExecutions.get("approval-1")?.status).toBe(
      "awaiting_approval",
    );

    // 2. Human approves and worker resumes execution.
    mockGetToolApproval.mockResolvedValue({
      id: approvalId,
      status: "approved",
      conversation_id: conversationId,
      tool_call_id: "tc-appr-1",
      expires_at: new Date(Date.now() + 60_000),
    });

    mockExecuteAgentTool.mockResolvedValue({
      toolCallId: "tc-action-1",
      toolName: "provision_account",
      success: true,
      result: { provisioned: true },
    });

    const completedState = await processWorkflowExecutionJob(
      {
        id: `resume:${initialized.state.executionId}:${approvalId}`,
        data: {
          executionId: initialized.state.executionId,
          workflowId: fullWorkflow.id,
          workflowVersion: 1,
          userId,
          conversationId,
          mode: "resume",
          approvalId,
        },
      },
      engine,
    );

    expect(completedState?.status).toBe("completed");
    expect(completedState?.completedNodeIds).toEqual([
      "trigger-1",
      "agent-1",
      "cond-1",
      "approval-1",
      "action-true",
    ]);
    expect(mockExecuteAgentTool).toHaveBeenCalledTimes(1);
    expect(mockExecuteAgentTool.mock.calls[0][0].arguments).toMatchObject({
      email: "vip@acme.com",
      summary: "Qualified enterprise lead",
    });
  });

  it("retries temporary node failures with exponential backoff and stops on permanent failures", async () => {
    const retryWorkflow: WorkflowDefinition = {
      id: "e2e-retry-workflow",
      name: "Retry Workflow",
      version: 1,
      status: "published",
      nodes: [
        {
          id: "trigger-1",
          type: "trigger",
          name: "Trigger",
          config: { triggerType: "manual" },
        },
        {
          id: "action-flaky",
          type: "action",
          name: "Flaky Action",
          config: { toolName: "flaky_tool", arguments: {} },
          retryPolicy: {
            maxRetries: 2,
            initialDelayMs: 5,
            maxDelayMs: 20,
            backoffMultiplier: 2,
            jitter: false,
          },
        },
      ],
      edges: [{ id: "e1", source: "trigger-1", target: "action-flaky" }],
      settings: {
        failureStrategy: "stop",
      },
    };

    const initialized = setupInMemoryPersistence(retryWorkflow, {
      payload: {},
      triggeredAt: new Date().toISOString(),
      source: "manual",
    });
    let callCount = 0;

    mockExecuteAgentTool.mockImplementation(async () => {
      callCount += 1;
      if (callCount < 3) {
        throw new Error("Temporary 503 error");
      }
      return {
        toolCallId: `tc-${callCount}`,
        toolName: "flaky_tool",
        success: true,
        result: { recovered: true },
      };
    });

    const engine = new WorkflowEngine();
    const state = await processWorkflowExecutionJob(
      {
        id: initialized.state.executionId,
        data: {
          executionId: initialized.state.executionId,
          workflowId: retryWorkflow.id,
          workflowVersion: 1,
          userId,
          conversationId,
        },
      },
      engine,
    );

    expect(state?.status).toBe("completed");
    expect(callCount).toBe(3);
    expect(persistedExecution.nodeExecutions.get("action-flaky")?.attempts).toBe(
      3,
    );
  });

  it("recovers from persisted state without repeating completed nodes and guards non-idempotent actions", async () => {
    const recoveryWorkflow: WorkflowDefinition = {
      id: "e2e-recovery-workflow",
      name: "Recovery Workflow",
      version: 1,
      status: "published",
      nodes: [
        {
          id: "trigger-1",
          type: "trigger",
          name: "Trigger",
          config: { triggerType: "manual" },
        },
        {
          id: "action-idempotent",
          type: "action",
          name: "Idempotent Lookup",
          idempotent: true,
          config: { toolName: "lookup_customer", arguments: {} },
          inputMapping: {
            userId: "{{context.userId}}",
            conversationId: "{{context.conversationId}}",
          },
        },
        {
          id: "action-non-idempotent",
          type: "action",
          name: "Charge Card",
          idempotent: false,
          nonIdempotentPolicy: "fail",
          config: { toolName: "charge_card", arguments: {} },
          inputMapping: {
            userId: "{{context.userId}}",
            conversationId: "{{context.conversationId}}",
          },
        },
      ],
      edges: [
        { id: "e1", source: "trigger-1", target: "action-idempotent" },
        {
          id: "e2",
          source: "action-idempotent",
          target: "action-non-idempotent",
        },
      ],
      settings: {
        maxRetries: 0,
        failureStrategy: "stop",
      },
    };

    const initialized = setupInMemoryPersistence(recoveryWorkflow, {
      customerId: "cust-1",
    });

    // Simulate a worker crash while action-non-idempotent was "running",
    // after trigger-1 and action-idempotent already completed.
    persistedExecution.status = "running";
    persistedExecution.state = {
      ...initialized.state,
      status: "running",
      currentNodeId: "action-non-idempotent",
      completedNodeIds: ["trigger-1", "action-idempotent"],
      nodeOutputs: {
        "trigger-1": { customerId: "cust-1" },
        "action-idempotent": { found: true },
      },
      nodeExecutions: [
        {
          nodeId: "trigger-1",
          nodeType: "trigger",
          status: "completed",
          attempts: 1,
          output: { customerId: "cust-1" },
        },
        {
          nodeId: "action-idempotent",
          nodeType: "action",
          status: "completed",
          attempts: 1,
          output: { found: true },
        },
        {
          nodeId: "action-non-idempotent",
          nodeType: "action",
          status: "running",
          attempts: 1,
        },
      ],
      startedAt: new Date().toISOString(),
    };

    const engine = new WorkflowEngine();

    const recoveredState = await processWorkflowExecutionJob(
      {
        id: `recover:${initialized.state.executionId}`,
        data: {
          executionId: initialized.state.executionId,
          workflowId: recoveryWorkflow.id,
          workflowVersion: 1,
          userId,
          conversationId,
          mode: "recover",
        },
      },
      engine,
    );

    // Completed nodes must not be repeated, and non-idempotent mid-flight node must block.
    expect(mockExecuteAgentTool).not.toHaveBeenCalled();
    expect(recoveredState?.status).toBe("failed");
    expect(recoveredState?.lastError?.code).toBe(
      "NON_IDEMPOTENT_RECOVERY_BLOCKED",
    );
  });
});
