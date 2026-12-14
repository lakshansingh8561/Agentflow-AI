import type {
  NonIdempotentPolicy,
  WorkflowDefinition,
  WorkflowNode,
  WorkflowRetryPolicy,
} from "@/modules/workflows/definitions/workflow.types";

export interface ResolvedRetryPolicy {
  maxRetries: number;
  initialDelayMs: number;
  maxDelayMs: number;
  backoffMultiplier: number;
  jitter: boolean;
}

export const DEFAULT_RETRY_POLICY: ResolvedRetryPolicy = {
  maxRetries: 2,
  initialDelayMs: 1000,
  maxDelayMs: 30000,
  backoffMultiplier: 2,
  jitter: true,
};

/**
 * Resolves the effective retry policy for a node by merging defaults,
 * workflow-level settings, and node-level overrides.
 */
export function resolveNodeRetryPolicy(
  workflow: WorkflowDefinition,
  node: WorkflowNode,
): ResolvedRetryPolicy {
  const workflowPolicy: Partial<WorkflowRetryPolicy> = {
    ...(workflow.settings.maxRetries !== undefined
      ? { maxRetries: workflow.settings.maxRetries }
      : {}),
    ...(workflow.settings.retryPolicy ?? {}),
  };

  const nodePolicy: Partial<WorkflowRetryPolicy> = node.retryPolicy ?? {};

  return {
    maxRetries:
      nodePolicy.maxRetries ??
      workflowPolicy.maxRetries ??
      DEFAULT_RETRY_POLICY.maxRetries,
    initialDelayMs:
      nodePolicy.initialDelayMs ??
      workflowPolicy.initialDelayMs ??
      DEFAULT_RETRY_POLICY.initialDelayMs,
    maxDelayMs:
      nodePolicy.maxDelayMs ??
      workflowPolicy.maxDelayMs ??
      DEFAULT_RETRY_POLICY.maxDelayMs,
    backoffMultiplier:
      nodePolicy.backoffMultiplier ??
      workflowPolicy.backoffMultiplier ??
      DEFAULT_RETRY_POLICY.backoffMultiplier,
    jitter:
      nodePolicy.jitter ??
      workflowPolicy.jitter ??
      DEFAULT_RETRY_POLICY.jitter,
  };
}

/**
 * Determines whether a node is safe to re-run automatically after an
 * interrupted or ambiguous execution.
 */
export function isNodeIdempotent(node: WorkflowNode): boolean {
  if (node.idempotent !== undefined) {
    return node.idempotent;
  }

  return node.type === "trigger" || node.type === "condition";
}

/**
 * Resolves the configured policy for non-idempotent nodes on recovery.
 */
export function resolveNonIdempotentPolicy(
  node: WorkflowNode,
): NonIdempotentPolicy {
  return node.nonIdempotentPolicy ?? "fail";
}

/**
 * Computes exponential backoff delay in milliseconds for a failed attempt (1-based).
 */
export function calculateExponentialBackoffMs(
  attempt: number,
  policy: ResolvedRetryPolicy,
  randomFn: () => number = Math.random,
): number {
  const exponent = Math.max(0, attempt - 1);
  const rawDelay = policy.initialDelayMs * Math.pow(policy.backoffMultiplier, exponent);
  const cappedDelay = Math.min(policy.maxDelayMs, rawDelay);

  if (!policy.jitter) {
    return Math.round(cappedDelay);
  }

  // Equal jitter: preserves at least 50% of the backoff delay while spreading retries.
  const factor = 0.5 + randomFn() * 0.5;
  return Math.round(cappedDelay * factor);
}

export interface ShouldRetryNodeFailureInput {
  error: {
    recoverable: boolean;
  };
  attempt: number;
  policy: ResolvedRetryPolicy;
}

/**
 * Determines whether a failed node execution attempt should be retried.
 */
export function shouldRetryNodeFailure(
  input: ShouldRetryNodeFailureInput,
): boolean {
  if (!input.error.recoverable) {
    return false;
  }

  return input.attempt <= input.policy.maxRetries;
}

/**
 * Waits for the specified delay unless aborted by the workflow AbortSignal.
 */
export function sleepWithAbort(
  delayMs: number,
  signal?: AbortSignal,
): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new Error("Workflow execution was cancelled."));
  }

  if (delayMs <= 0) {
    return Promise.resolve();
  }

  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, delayMs);

    const onAbort = () => {
      clearTimeout(timer);
      cleanup();
      reject(new Error("Workflow execution was cancelled."));
    };

    const cleanup = () => {
      signal?.removeEventListener("abort", onAbort);
    };

    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
