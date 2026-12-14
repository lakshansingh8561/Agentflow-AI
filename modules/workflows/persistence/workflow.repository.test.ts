import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockWorkflowExecutionsFindFirst,
  mockWorkflowExecutionsFindMany,
  mockWorkflowExecutionsCount,
  mockWorkflowExecutionsUpdateMany,
  mockNodeExecutionsFindFirst,
  mockNodeExecutionsCreate,
  mockNodeExecutionsUpdate,
  mockNodeExecutionsFindMany,
} = vi.hoisted(() => ({
  mockWorkflowExecutionsFindFirst: vi.fn(),
  mockWorkflowExecutionsFindMany: vi.fn(),
  mockWorkflowExecutionsCount: vi.fn(),
  mockWorkflowExecutionsUpdateMany: vi.fn(),
  mockNodeExecutionsFindFirst: vi.fn(),
  mockNodeExecutionsCreate: vi.fn(),
  mockNodeExecutionsUpdate: vi.fn(),
  mockNodeExecutionsFindMany: vi.fn(),
}));

vi.mock("@/lib/security/with-user", () => ({
  withUser: vi.fn(async (_userId: string, fn: (tx: unknown) => Promise<unknown>) =>
    fn({
      workflow_executions: {
        findFirst: mockWorkflowExecutionsFindFirst,
        findMany: mockWorkflowExecutionsFindMany,
        count: mockWorkflowExecutionsCount,
        updateMany: mockWorkflowExecutionsUpdateMany,
      },
      workflow_node_executions: {
        findFirst: mockNodeExecutionsFindFirst,
        create: mockNodeExecutionsCreate,
        update: mockNodeExecutionsUpdate,
        findMany: mockNodeExecutionsFindMany,
      },
    }),
  ),
}));

import { initializeWorkflowExecution } from "@/modules/workflows/engine/workflow-execution.service";
import {
  getWorkflowExecutionWithNodes,
  getWorkflowNodeExecutions,
  listWorkflowExecutions,
  updateWorkflowExecutionRecord,
} from "./workflow.repository";

const sampleWorkflow = {
  id: "wf-repo-test",
  name: "Repo Test",
  version: 1,
  status: "published" as const,
  nodes: [
    {
      id: "trigger-1",
      type: "trigger" as const,
      name: "Trigger",
      config: { triggerType: "manual" as const },
    },
  ],
  edges: [],
  settings: {
    maxRetries: 2,
    failureStrategy: "stop" as const,
  },
};

describe("workflow.repository", () => {
  const userId = "550e8400-e29b-41d4-a716-446655440000";
  const conversationId = "550e8400-e29b-41d4-a716-446655440001";

  beforeEach(() => {
    vi.clearAllMocks();
    mockWorkflowExecutionsUpdateMany.mockResolvedValue({ count: 1 });
  });

  it("updates execution record and creates/updates node execution record atomically", async () => {
    const initialized = initializeWorkflowExecution({
      workflow: sampleWorkflow,
      userId,
      conversationId,
    });

    const nodeRecord = {
      nodeId: "trigger-1",
      nodeType: "trigger" as const,
      status: "completed" as const,
      input: { hello: "world" },
      output: { ok: true },
      attempts: 1,
      maxAttempts: 3,
      idempotencyKey: `${initialized.state.executionId}:trigger-1`,
      startedAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
    };

    mockNodeExecutionsFindFirst.mockResolvedValueOnce(null);

    await updateWorkflowExecutionRecord({
      executionId: initialized.state.executionId,
      userId,
      context: initialized.context,
      state: {
        ...initialized.state,
        status: "running",
        nodeExecutions: [nodeRecord],
      },
      latestNode: nodeRecord,
    });

    expect(mockWorkflowExecutionsUpdateMany).toHaveBeenCalledTimes(1);
    expect(mockNodeExecutionsCreate).toHaveBeenCalledTimes(1);
    expect(mockNodeExecutionsCreate.mock.calls[0][0].data.node_id).toBe(
      "trigger-1",
    );

    mockNodeExecutionsFindFirst.mockResolvedValueOnce({ id: "node-row-1" });

    await updateWorkflowExecutionRecord({
      executionId: initialized.state.executionId,
      userId,
      context: initialized.context,
      state: {
        ...initialized.state,
        status: "completed",
        nodeExecutions: [nodeRecord],
      },
      latestNode: nodeRecord,
    });

    expect(mockNodeExecutionsUpdate).toHaveBeenCalledTimes(1);
  });

  it("retrieves node executions, execution with nodes, and paginated history", async () => {
    mockNodeExecutionsFindMany.mockResolvedValue([{ id: "n1", node_id: "trigger-1" }]);
    const nodes = await getWorkflowNodeExecutions("exec-1", userId);
    expect(nodes).toHaveLength(1);

    mockWorkflowExecutionsFindFirst.mockResolvedValue({
      id: "exec-1",
      node_executions: [{ id: "n1" }],
    });
    const withNodes = await getWorkflowExecutionWithNodes("exec-1", userId);
    expect(withNodes?.node_executions).toHaveLength(1);

    mockWorkflowExecutionsFindMany.mockResolvedValue([{ id: "exec-1" }]);
    mockWorkflowExecutionsCount.mockResolvedValue(1);
    const history = await listWorkflowExecutions({
      userId,
      workflowId: "wf-repo-test",
      limit: 10,
      offset: 0,
    });
    expect(history.items).toHaveLength(1);
    expect(history.total).toBe(1);
  });
});
