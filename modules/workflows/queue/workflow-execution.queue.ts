
import "server-only";

import { Queue } from "bullmq";

import { createRedisConnection } from "./redis.connection";

export const WORKFLOW_EXECUTION_QUEUE = "workflow-execution";

export type WorkflowExecutionJobMode = "start" | "resume" | "recover";

export interface WorkflowExecutionJobPayload {
  executionId: string;
  workflowId: string;
  workflowVersion: number;
  userId: string;
  conversationId: string;
  triggerInput?: unknown;
  mode?: WorkflowExecutionJobMode;
  approvalId?: string;
}

let workflowExecutionQueue: Queue<WorkflowExecutionJobPayload> | null = null;

export function getWorkflowExecutionQueue(): Queue<WorkflowExecutionJobPayload> {
  if (!workflowExecutionQueue) {
    workflowExecutionQueue = new Queue<WorkflowExecutionJobPayload>(
      WORKFLOW_EXECUTION_QUEUE,
      {
        connection: createRedisConnection(),
        defaultJobOptions: {
          attempts: 3,
          backoff: {
            type: "exponential",
            delay: 1000,
          },
          removeOnComplete: {
            age: 86400,
            count: 1000,
          },
          removeOnFail: {
            age: 604800,
            count: 5000,
          },
        },
      },
    );
  }

  return workflowExecutionQueue;
}

export async function closeWorkflowExecutionQueue(): Promise<void> {
  if (!workflowExecutionQueue) {
    return;
  }

  const queue = workflowExecutionQueue;
  workflowExecutionQueue = null;

  await queue.close();
}

export interface WorkflowExecutionJobStatus {
  jobId: string;
  state: string;
  attemptsMade: number;
  failedReason?: string;
}

export async function enqueueWorkflowExecutionJob(
  payload: WorkflowExecutionJobPayload,
): Promise<string> {
  const queue = getWorkflowExecutionQueue();
  const job = await queue.add(
    "execute-workflow",
    {
      ...payload,
      mode: payload.mode ?? "start",
    },
    {
      jobId: payload.executionId,
    },
  );

  return job.id ?? payload.executionId;
}

export async function enqueueWorkflowResumeJob(
  payload: Omit<WorkflowExecutionJobPayload, "mode" | "triggerInput"> & {
    approvalId: string;
  },
): Promise<string> {
  const queue = getWorkflowExecutionQueue();
  const jobId = `resume:${payload.executionId}:${payload.approvalId}`;
  const job = await queue.add(
    "resume-workflow",
    {
      ...payload,
      mode: "resume",
    },
    {
      jobId,
    },
  );

  return job.id ?? jobId;
}

export async function enqueueWorkflowRecoveryJob(
  payload: Omit<WorkflowExecutionJobPayload, "mode">,
): Promise<string> {
  const queue = getWorkflowExecutionQueue();
  const jobId = `recover:${payload.executionId}:${Date.now()}`;
  const job = await queue.add(
    "recover-workflow",
    {
      ...payload,
      mode: "recover",
    },
    {
      jobId,
    },
  );

  return job.id ?? jobId;
}

export async function listFailedWorkflowJobs(
  start = 0,
  end = 50,
): Promise<WorkflowExecutionJobStatus[]> {
  const queue = getWorkflowExecutionQueue();
  const jobs = await queue.getFailed(start, end);

  return jobs.map((job) => ({
    jobId: job.id ?? job.data.executionId,
    state: "failed",
    attemptsMade: job.attemptsMade,
    ...(job.failedReason ? { failedReason: job.failedReason } : {}),
  }));
}

export async function getWorkflowJobStatus(
  executionId: string,
): Promise<WorkflowExecutionJobStatus | null> {
  const queue = getWorkflowExecutionQueue();
  const job = await queue.getJob(executionId);

  if (!job) {
    return null;
  }

  const state = await job.getState();

  return {
    jobId: job.id ?? executionId,
    state,
    attemptsMade: job.attemptsMade,
    ...(job.failedReason ? { failedReason: job.failedReason } : {}),
  };
}

export async function removeWorkflowJob(executionId: string): Promise<boolean> {
  const queue = getWorkflowExecutionQueue();
  const job = await queue.getJob(executionId);

  if (!job) {
    return false;
  }

  const state = await job.getState();

  if (state === "waiting" || state === "delayed") {
    await job.remove();
    return true;
  }

  return false;
}
