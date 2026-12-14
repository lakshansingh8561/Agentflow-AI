
import { describe, expect, it, vi } from "vitest";

import { createDefaultNodeExecutorRegistry } from "./default-node-executor.registry";

vi.mock("@/modules/agents/services/agent-graph.service", () => ({
  streamAgentExecution: vi.fn(),
  resumeAgentExecution: vi.fn(),
}));

const executorMocks = vi.hoisted(() => ({
  TriggerNodeExecutor: vi.fn().mockImplementation(() => ({
    nodeType: "trigger",
    execute: vi.fn(),
  })),
  AIAgentNodeExecutor: vi.fn().mockImplementation(() => ({
    nodeType: "ai_agent",
    execute: vi.fn(),
  })),
  ConditionNodeExecutor: vi.fn().mockImplementation(() => ({
    nodeType: "condition",
    execute: vi.fn(),
  })),
  ActionNodeExecutor: vi.fn().mockImplementation(() => ({
    nodeType: "action",
    execute: vi.fn(),
  })),
  ApprovalNodeExecutor: vi.fn().mockImplementation(() => ({
    nodeType: "approval",
    execute: vi.fn(),
  })),
}));

vi.mock("@/modules/workflows/nodes/trigger/trigger.executor", () => ({
  TriggerNodeExecutor: executorMocks.TriggerNodeExecutor,
}));

vi.mock("@/modules/workflows/nodes/ai-agent/ai-agent.executor", () => ({
  AIAgentNodeExecutor: executorMocks.AIAgentNodeExecutor,
}));

vi.mock("@/modules/workflows/nodes/condition/condition.executor", () => ({
  ConditionNodeExecutor: executorMocks.ConditionNodeExecutor,
}));

vi.mock("@/modules/workflows/nodes/action/action.executor", () => ({
  ActionNodeExecutor: executorMocks.ActionNodeExecutor,
}));

vi.mock("@/modules/workflows/nodes/approval/approval.executor", () => ({
  ApprovalNodeExecutor: executorMocks.ApprovalNodeExecutor,
}));

describe("createDefaultNodeExecutorRegistry", () => {
  it("registers all five supported node executors", () => {
    const registry = createDefaultNodeExecutorRegistry();

    expect(registry.has("trigger")).toBe(true);
    expect(registry.has("ai_agent")).toBe(true);
    expect(registry.has("condition")).toBe(true);
    expect(registry.has("action")).toBe(true);
    expect(registry.has("approval")).toBe(true);
  });

  it("returns an executor for every supported node type", () => {
    const registry = createDefaultNodeExecutorRegistry();

    const nodeTypes = [
      "trigger",
      "ai_agent",
      "condition",
      "action",
      "approval",
    ] as const;

    for (const nodeType of nodeTypes) {
      expect(registry.get(nodeType).nodeType).toBe(nodeType);
    }
  });

  it("creates an independent registry for each invocation", () => {
    const first = createDefaultNodeExecutorRegistry();
    const second = createDefaultNodeExecutorRegistry();

    expect(first).not.toBe(second);
    expect(first.get("trigger")).not.toBe(second.get("trigger"));
  });
});
