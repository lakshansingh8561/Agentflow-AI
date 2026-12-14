import { describe, expect, it } from "vitest";

import type { WorkflowNodeExecutor } from "@/modules/workflows/execution/node-executor.types";

import { NodeExecutorRegistry } from "./node-executor.registry";

function createExecutor(
  nodeType: WorkflowNodeExecutor["nodeType"],
): WorkflowNodeExecutor {
  return {
    nodeType,
    execute: async () => ({
      status: "completed",
    }),
  } as WorkflowNodeExecutor;
}

describe("NodeExecutorRegistry", () => {
  it("should register an executor", () => {
    const registry = new NodeExecutorRegistry();

    registry.register(createExecutor("trigger"));

    expect(registry.has("trigger")).toBe(true);
  });

  it("should retrieve a registered executor", () => {
    const registry = new NodeExecutorRegistry();
    const executor = createExecutor("trigger");

    registry.register(executor);

    expect(registry.get("trigger")).toBe(executor);
  });

  it("should reject duplicate executor registration", () => {
    const registry = new NodeExecutorRegistry();

    registry.register(createExecutor("trigger"));

    expect(() =>
      registry.register(createExecutor("trigger")),
    ).toThrow('already registered');
  });

  it("should reject an unregistered executor lookup", () => {
    const registry = new NodeExecutorRegistry();

    expect(() => registry.get("action")).toThrow(
      'No executor registered for node type "action"',
    );
  });

  it("should report whether an executor exists", () => {
    const registry = new NodeExecutorRegistry();

    expect(registry.has("trigger")).toBe(false);

    registry.register(createExecutor("trigger"));

    expect(registry.has("trigger")).toBe(true);
  });
});