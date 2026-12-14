import { describe, expect, it } from "vitest";

import type { WorkflowDefinition } from "@/modules/workflows/definitions/workflow.types";
import {
  calculateExponentialBackoffMs,
  isNodeIdempotent,
  resolveNodeRetryPolicy,
  resolveNonIdempotentPolicy,
  shouldRetryNodeFailure,
  sleepWithAbort,
} from "./retry-policy.service";

const baseWorkflow: WorkflowDefinition = {
  id: "wf-retry-test",
  name: "Retry Test Workflow",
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
      id: "action-1",
      type: "action",
      name: "Action",
      config: { toolName: "send_email", arguments: {} },
    },
  ],
  edges: [{ id: "e1", source: "trigger-1", target: "action-1" }],
  settings: {
    maxRetries: 3,
    retryPolicy: {
      maxRetries: 3,
      initialDelayMs: 500,
      maxDelayMs: 5000,
      backoffMultiplier: 2,
      jitter: false,
    },
    failureStrategy: "stop",
  },
};

describe("retry-policy.service", () => {
  it("merges workflow and node retry policies with node precedence", () => {
    const nodeWithOverride = {
      ...baseWorkflow.nodes[1],
      retryPolicy: {
        maxRetries: 1,
        initialDelayMs: 200,
        maxDelayMs: 1000,
        backoffMultiplier: 3,
        jitter: true,
      },
    };

    const policy = resolveNodeRetryPolicy(baseWorkflow, nodeWithOverride);
    expect(policy).toEqual({
      maxRetries: 1,
      initialDelayMs: 200,
      maxDelayMs: 1000,
      backoffMultiplier: 3,
      jitter: true,
    });

    const defaultNodePolicy = resolveNodeRetryPolicy(
      baseWorkflow,
      baseWorkflow.nodes[0],
    );
    expect(defaultNodePolicy.maxRetries).toBe(3);
    expect(defaultNodePolicy.initialDelayMs).toBe(500);
  });

  it("calculates exponential backoff with cap and optional jitter", () => {
    const policy = {
      maxRetries: 4,
      initialDelayMs: 1000,
      maxDelayMs: 5000,
      backoffMultiplier: 2,
      jitter: false,
    };

    expect(calculateExponentialBackoffMs(1, policy)).toBe(1000);
    expect(calculateExponentialBackoffMs(2, policy)).toBe(2000);
    expect(calculateExponentialBackoffMs(3, policy)).toBe(4000);
    expect(calculateExponentialBackoffMs(4, policy)).toBe(5000);

    const jitterPolicy = { ...policy, jitter: true };
    expect(calculateExponentialBackoffMs(2, jitterPolicy, () => 0)).toBe(1000);
    expect(calculateExponentialBackoffMs(2, jitterPolicy, () => 1)).toBe(2000);
  });

  it("retries only recoverable failures within maxRetries", () => {
    const policy = {
      maxRetries: 2,
      initialDelayMs: 100,
      maxDelayMs: 1000,
      backoffMultiplier: 2,
      jitter: false,
    };

    expect(
      shouldRetryNodeFailure({
        error: { recoverable: true },
        attempt: 1,
        policy,
      }),
    ).toBe(true);

    expect(
      shouldRetryNodeFailure({
        error: { recoverable: true },
        attempt: 2,
        policy,
      }),
    ).toBe(true);

    expect(
      shouldRetryNodeFailure({
        error: { recoverable: true },
        attempt: 3,
        policy,
      }),
    ).toBe(false);

    expect(
      shouldRetryNodeFailure({
        error: { recoverable: false },
        attempt: 1,
        policy,
      }),
    ).toBe(false);
  });

  it("identifies default idempotency by node type and respects overrides", () => {
    expect(isNodeIdempotent(baseWorkflow.nodes[0])).toBe(true);
    expect(isNodeIdempotent(baseWorkflow.nodes[1])).toBe(false);
    expect(
      isNodeIdempotent({ ...baseWorkflow.nodes[1], idempotent: true }),
    ).toBe(true);
    expect(resolveNonIdempotentPolicy(baseWorkflow.nodes[1])).toBe("fail");
  });

  it("rejects sleepWithAbort when signal is aborted", async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(sleepWithAbort(100, controller.signal)).rejects.toThrow(
      "Workflow execution was cancelled.",
    );
  });
});
