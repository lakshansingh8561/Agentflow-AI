import "server-only";

import { UnrecoverableError, Worker, type Job } from "bullmq";

import { WorkflowDefinitionSchema } from "@/modules/workflows/definitions/workflow.schema";
import { WorkflowEngine } from "@/modules/workflows/engine/workflow-engine";
import {
  failWorkflowExecution,
  recordWorkflowExecutionError,
  retryWorkflowExecution,
} from "@/modules/workflows/engine/workflow-execution.service";
import type { WorkflowExecutionContext } from "@/modules/workflows/execution/execution.context";
import type {
  NodeExecutionRecord,
  WorkflowExecutionState,
} from "@/modules/workflows/execution/execution.types";
import {
  getWorkflowExecutionRecord,
  updateWorkflowExecutionRecord,
} from "@/modules/workflows/persistence/workflow.repository";

import { createRedisConnection } from "./redis.connection";
import {
  WORKFLOW_EXECUTION_QUEUE,
  type WorkflowExecutionJobPayload,
} from "./workflow-execution.queue";

let workflowExecutionWorker: Worker<WorkflowExecutionJobPayload> | null = null;

function getWorkerConcurrency(): number {
  const raw = Number(process.env.WORKFLOW_WORKER_CONCURRENCY ?? "5");

  if (!Number.isFinite(raw) || raw < 1) {
    return 5;
  }

  return Math.floor(raw);
}

export type WorkflowWorkerJob = Pick<
  Job<WorkflowExecutionJobPayload>,
  "id" | "data"
> & {
  attemptsMade?: number;
  opts?: {
    attempts?: number;
  };
};

/**
 * Processes a single queued workflow execution, resume, or recovery job.
 */
export async function processWorkflowExecutionJob(
  job: WorkflowWorkerJob,
  engine: WorkflowEngine = new WorkflowEngine(),
): Promise<WorkflowExecutionState | null> {
  const {
    executionId,
    userId,
    triggerInput,
    mode = "start",
    approvalId,
  } = job.data;

  const record = await getWorkflowExecutionRecord(executionId, userId);

  if (!record) {
    throw new UnrecoverableError(
      `Workflow execution "${executionId}" was not found.`,
    );
  }

  const workflow = WorkflowDefinitionSchema.parse(record.workflow_definition);
  const context = record.context as unknown as WorkflowExecutionContext;
  const initialState = record.state as unknown as WorkflowExecutionState;

  let latestState = initialState;

  const onProgress = async (
    nextState: WorkflowExecutionState,
    latestNode?: NodeExecutionRecord,
  ) => {
    latestState = nextState;
    await updateWorkflowExecutionRecord({
      executionId,
      userId,
      context,
      state: nextState,
      latestNode,
    });
  };

  try {
    if (mode === "resume") {
      if (record.status !== "awaiting_approval" || !approvalId) {
        console.info(
          `[workflow-worker] Skipping resume for ${executionId} (status: ${record.status}).`,
        );
        return null;
      }

      const finalState = await engine.resume({
        workflow,
        context,
        state: initialState,
        approvalId,
        onProgress,
      });

      await updateWorkflowExecutionRecord({
        executionId,
        userId,
        context,
        state: finalState,
      });

      return finalState;
    }

    if (mode === "recover") {
      if (
        record.status === "completed" ||
        record.status === "cancelled" ||
        record.status === "awaiting_approval" ||
        record.status === "waiting_for_clarification"
      ) {
        console.info(
          `[workflow-worker] Skipping recovery for ${executionId} (status: ${record.status}).`,
        );
        return null;
      }

      const finalState = await engine.recover({
        workflow,
        context,
        state: initialState,
        triggerInput: record.trigger_input ?? triggerInput,
        onProgress,
      });

      await updateWorkflowExecutionRecord({
        executionId,
        userId,
        context,
        state: finalState,
      });

      return finalState;
    }

    // mode === "start":
    // If BullMQ is retrying a crashed job whose status is already running/retrying,
    // recover from persisted state instead of restarting from node 1.
    if (record.status === "running" || record.status === "retrying") {
      const recoveredState = await engine.recover({
        workflow,
        context,
        state: initialState,
        triggerInput: record.trigger_input ?? triggerInput,
        onProgress,
      });

      await updateWorkflowExecutionRecord({
        executionId,
        userId,
        context,
        state: recoveredState,
      });

      return recoveredState;
    }

    if (record.status !== "pending") {
      console.info(
        `[workflow-worker] Skipping execution ${executionId} (status: ${record.status}).`,
      );
      return null;
    }

    const finalState = await engine.start({
      workflow,
      context,
      state: initialState,
      triggerInput: record.trigger_input ?? triggerInput,
      onProgress,
    });

    await updateWorkflowExecutionRecord({
      executionId,
      userId,
      context,
      state: finalState,
    });

    return finalState;
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Background workflow execution failed.";

    const attemptsMade = (job.attemptsMade ?? 0) + 1;
    const maxAttempts = job.opts?.attempts ?? 1;
    const isFinalAttempt =
      error instanceof UnrecoverableError || attemptsMade >= maxAttempts;

    let nextState = latestState;

    if (
      nextState.status !== "failed" &&
      nextState.status !== "completed" &&
      nextState.status !== "cancelled"
    ) {
      if (isFinalAttempt) {
        nextState = failWorkflowExecution(nextState, {
          code: "WORKER_EXECUTION_FAILED",
          message,
          nodeId: nextState.currentNodeId ?? undefined,
          recoverable: false,
        });
      } else if (nextState.status === "running") {
        nextState = retryWorkflowExecution(nextState, {
          code: "WORKER_RETRY_SCHEDULED",
          message,
          nodeId: nextState.currentNodeId ?? undefined,
          recoverable: true,
        });
      } else {
        nextState = recordWorkflowExecutionError(nextState, {
          code: "WORKER_RETRY_SCHEDULED",
          message,
          nodeId: nextState.currentNodeId ?? undefined,
          recoverable: true,
        });
      }

      await updateWorkflowExecutionRecord({
        executionId,
        userId,
        context,
        state: nextState,
      }).catch((persistError: unknown) => {
        console.error(
          `[workflow-worker] Failed to persist error state for ${executionId}:`,
          persistError,
        );
      });
    }

    throw error;
  }
}

/**
 * Starts the BullMQ background worker for workflow executions.
 */
export function createWorkflowExecutionWorker(): Worker<WorkflowExecutionJobPayload> {
  if (workflowExecutionWorker) {
    return workflowExecutionWorker;
  }

  const engine = new WorkflowEngine();
  const worker = new Worker<WorkflowExecutionJobPayload>(
    WORKFLOW_EXECUTION_QUEUE,
    async (job) => processWorkflowExecutionJob(job, engine),
    {
      connection: createRedisConnection(),
      concurrency: getWorkerConcurrency(),
    },
  );

  worker.on("completed", (job) => {
    console.info(
      `[workflow-worker] Job ${job.id ?? job.data.executionId} completed.`,
    );
  });

  worker.on("failed", (job, error) => {
    console.error(
      `[workflow-worker] Job ${job?.id ?? job?.data.executionId ?? "unknown"} failed:`,
      error,
    );
  });

  worker.on("error", (error) => {
    console.error("[workflow-worker] Worker error:", error);
  });

  workflowExecutionWorker = worker;
  return worker;
}

/**
 * Gracefully stops the active workflow execution worker.
 */
export async function closeWorkflowExecutionWorker(): Promise<void> {
  if (!workflowExecutionWorker) {
    return;
  }

  const worker = workflowExecutionWorker;
  workflowExecutionWorker = null;

  await worker.close();
}
