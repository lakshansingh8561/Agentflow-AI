
import "server-only";

import type {
  WorkflowExecutionEngine,
  WorkflowProgressCallback,
  StartWorkflowExecutionInput,
  ResumeWorkflowExecutionInput,
  RecoverWorkflowExecutionInput,
} from "./engine.types";

import { createDefaultNodeExecutorRegistry } from "./default-node-executor.registry";
import type { NodeExecutorRegistry } from "./node-executor.registry";

import {
  startWorkflowExecution,
  transitionWorkflowExecution,
  updateWorkflowExecutionProgress,
  recordWorkflowExecutionError,
  retryWorkflowExecution,
  recoverWorkflowExecution,
  completeWorkflowExecution,
  failWorkflowExecution,
} from "./workflow-execution.service";

import {
  calculateExponentialBackoffMs,
  isNodeIdempotent,
  resolveNodeRetryPolicy,
  resolveNonIdempotentPolicy,
  shouldRetryNodeFailure,
  sleepWithAbort,
} from "./retry-policy.service";

import {
  getFirstWorkflowNode,
  getNextWorkflowNode,
  getNextWorkflowNodeForBranch,
} from "./workflow-graph.service";

import {
  mapWorkflowNodeInput,
  mapWorkflowNodeOutput,
} from "./node-input.mapper";

import { getToolApproval } from "@/modules/agents/services/tool-approval.service";
import { resumeAgentExecution } from "@/modules/agents/services/agent-graph.service";
import { AIAgentNodeOutputSchema } from "@/modules/workflows/nodes/ai-agent/ai-agent.schema";

import type {
  PendingWorkflowApproval,
  NodeExecutionRecord,
  WorkflowExecutionState,
} from "@/modules/workflows/execution/execution.types";

import type { WorkflowExecutionContext } from "@/modules/workflows/execution/execution.context";

async function validatePendingApproval(
  approval: PendingWorkflowApproval,
  context: WorkflowExecutionContext,
): Promise<boolean> {
  const record = await getToolApproval(
    approval.approvalId,
    context.userId,
  );

  if (!record) {
    return false;
  }

  return (
    record.status === "approved" &&
    record.conversation_id === context.conversationId &&
    record.tool_call_id === approval.toolCallId &&
    record.expires_at > new Date() &&
    (approval.source !== "ai_agent" ||
      record.thread_id === approval.threadId)
  );
}

function getNodeExecutionRecord(
  state: WorkflowExecutionState,
  nodeId: string,
): NodeExecutionRecord {
  const record = state.nodeExecutions.find(
    (item) => item.nodeId === nodeId,
  );

  if (!record) {
    throw new Error("Paused node execution record was not found.");
  }

  return record;
}

function getPreviousNodeId(
  workflow: StartWorkflowExecutionInput["workflow"],
  nodeId: string,
): string | undefined {
  return workflow.edges.find(
    (edge) => edge.target === nodeId,
  )?.source;
}

function validateResumeContext(
  input: ResumeWorkflowExecutionInput,
): void {
  const { state, workflow, context } = input;

  if (
    state.workflowId !== workflow.id ||
    state.workflowVersion !== workflow.version ||
    state.userId !== context.userId ||
    state.executionId !== context.executionId ||
    state.workflowId !== context.workflowId ||
    state.workflowVersion !== context.workflowVersion
  ) {
    throw new Error("Workflow execution context does not match.");
  }
}

export class WorkflowEngine implements WorkflowExecutionEngine {
  constructor(
    private readonly registry: NodeExecutorRegistry =
      createDefaultNodeExecutorRegistry(),
  ) {}

  private mapNodeOutput(
    workflow: StartWorkflowExecutionInput["workflow"],
    node: StartWorkflowExecutionInput["workflow"]["nodes"][number],
    context: WorkflowExecutionContext,
    state: WorkflowExecutionState,
    output: unknown,
    previousNodeId?: string,
  ): unknown {
    return mapWorkflowNodeOutput({
      workflow,
      node,
      context,
      state,
      previousNodeId,
      output,
    });
  }

  private getNextNodeAfter(
    workflow: StartWorkflowExecutionInput["workflow"],
    node: StartWorkflowExecutionInput["workflow"]["nodes"][number],
    branch?: "true" | "false",
  ) {
    if (node.type === "condition") {
      if (branch !== "true" && branch !== "false") {
        return null;
      }

      return getNextWorkflowNodeForBranch(workflow, node.id, branch);
    }

    return getNextWorkflowNode(workflow, node.id);
  }

  private async executeNodes(
    workflow: StartWorkflowExecutionInput["workflow"],
    context: WorkflowExecutionContext,
    initialState: WorkflowExecutionState,
    initialNode: ReturnType<typeof getFirstWorkflowNode> | null,
    initialPreviousNodeId?: string,
    triggerInput?: unknown,
    onProgress?: WorkflowProgressCallback,
    isRecovery = false,
  ): Promise<WorkflowExecutionState> {
    let state = initialState;
    let currentNode = initialNode;
    let previousNodeId = initialPreviousNodeId;

    try {
      while (currentNode) {
        if (context.signal?.aborted) {
          throw new Error("Workflow execution was cancelled.");
        }

        const existingRecord = state.nodeExecutions.find(
          (item) => item.nodeId === currentNode?.id,
        );

        // Never re-execute a node that already completed or was intentionally skipped.
        if (
          state.completedNodeIds.includes(currentNode.id) ||
          existingRecord?.status === "completed" ||
          existingRecord?.status === "skipped"
        ) {
          const existingOutput =
            existingRecord?.output ?? state.nodeOutputs[currentNode.id];
          const existingBranch =
            existingOutput &&
            typeof existingOutput === "object" &&
            "branch" in existingOutput
              ? ((existingOutput as { branch?: unknown }).branch as
                  | "true"
                  | "false"
                  | undefined)
              : undefined;

          previousNodeId = currentNode.id;
          currentNode = this.getNextNodeAfter(
            workflow,
            currentNode,
            existingBranch,
          );
          continue;
        }

        // Guard non-idempotent nodes when recovering from an interrupted run.
        if (
          isRecovery &&
          existingRecord &&
          (existingRecord.status === "running" ||
            existingRecord.status === "retrying") &&
          !isNodeIdempotent(currentNode)
        ) {
          const nonIdempotentPolicy = resolveNonIdempotentPolicy(currentNode);

          if (nonIdempotentPolicy === "fail") {
            const now = new Date().toISOString();
            const blockedError = {
              code: "NON_IDEMPOTENT_RECOVERY_BLOCKED",
              message: `Node "${currentNode.id}" is non-idempotent and cannot be automatically re-executed after an interruption.`,
              nodeId: currentNode.id,
              recoverable: false,
              occurredAt: now,
            };

            const failedRecord: NodeExecutionRecord = {
              ...existingRecord,
              status: "failed",
              error: blockedError,
              lastErrorAt: now,
              completedAt: now,
            };

            state = updateWorkflowExecutionProgress(state, failedRecord);
            state = failWorkflowExecution(state, {
              code: blockedError.code,
              message: blockedError.message,
              nodeId: currentNode.id,
              recoverable: false,
            });
            await onProgress?.(state, failedRecord);
            return state;
          }

          if (nonIdempotentPolicy === "skip") {
            const now = new Date().toISOString();
            const skippedRecord: NodeExecutionRecord = {
              ...existingRecord,
              status: "skipped",
              completedAt: now,
            };

            state = updateWorkflowExecutionProgress(state, skippedRecord);
            await onProgress?.(state, skippedRecord);

            previousNodeId = currentNode.id;
            currentNode = getNextWorkflowNode(workflow, currentNode.id);
            continue;
          }
        }

        const nodeInput = mapWorkflowNodeInput({
          workflow,
          node: currentNode,
          context,
          state,
          triggerInput,
          previousNodeId,
        });

        const policy = resolveNodeRetryPolicy(workflow, currentNode);
        const maxAttempts = 1 + policy.maxRetries;
        const idempotencyKey =
          existingRecord?.idempotencyKey ??
          `${state.executionId}:${currentNode.id}`;
        const firstStartedAt =
          existingRecord?.startedAt ?? new Date().toISOString();
        let attempt =
          isRecovery && existingRecord?.status === "failed"
            ? existingRecord.attempts
            : 0;

        let completedResult:
          | Awaited<ReturnType<ReturnType<NodeExecutorRegistry["get"]>["execute"]>>
          | undefined;
        let nodeSkippedOnFailure = false;

        while (true) {
          if (context.signal?.aborted) {
            throw new Error("Workflow execution was cancelled.");
          }

          attempt += 1;

          const runningRecord: NodeExecutionRecord = {
            nodeId: currentNode.id,
            nodeType: currentNode.type,
            status: "running",
            input: nodeInput,
            attempts: attempt,
            maxAttempts,
            idempotencyKey,
            startedAt: firstStartedAt,
          };

          state = updateWorkflowExecutionProgress(state, runningRecord);
          await onProgress?.(state, runningRecord);

          const executor = this.registry.get(currentNode.type);
          let result: Awaited<ReturnType<typeof executor.execute>>;

          try {
            result = await executor.execute(
              currentNode as never,
              nodeInput,
              context,
            );
          } catch (execError) {
            if (
              execError instanceof Error &&
              execError.message === "Workflow execution was cancelled."
            ) {
              throw execError;
            }

            result = {
              status: "failed",
              error: {
                code: "NODE_EXECUTION_ERROR",
                message:
                  execError instanceof Error
                    ? execError.message
                    : "Workflow node threw an unexpected error.",
                recoverable: true,
              },
            };
          }

          const now = new Date().toISOString();

          if (result.status === "failed") {
            const nodeError = {
              code: result.error?.code ?? "NODE_EXECUTION_FAILED",
              message: result.error?.message ?? "Workflow node failed.",
              nodeId: currentNode.id,
              recoverable: result.error?.recoverable ?? false,
              occurredAt: now,
            };

            if (
              shouldRetryNodeFailure({
                error: nodeError,
                attempt,
                policy,
              })
            ) {
              const delayMs = calculateExponentialBackoffMs(attempt, policy);
              const nextRetryAt = new Date(Date.now() + delayMs).toISOString();

              const retryingRecord: NodeExecutionRecord = {
                ...runningRecord,
                status: "retrying",
                error: nodeError,
                lastErrorAt: now,
                nextRetryAt,
              };

              state = updateWorkflowExecutionProgress(state, retryingRecord);
              state = retryWorkflowExecution(state, {
                code: nodeError.code,
                message: nodeError.message,
                nodeId: currentNode.id,
                recoverable: true,
              });
              await onProgress?.(state, retryingRecord);

              await sleepWithAbort(delayMs, context.signal);
              state = transitionWorkflowExecution(state, "running");
              continue;
            }

            const failedRecord: NodeExecutionRecord = {
              ...runningRecord,
              status: "failed",
              error: nodeError,
              lastErrorAt: now,
              completedAt: now,
            };

            state = updateWorkflowExecutionProgress(state, failedRecord);

            if (
              workflow.settings.failureStrategy === "continue" &&
              currentNode.type !== "condition"
            ) {
              state = recordWorkflowExecutionError(state, {
                code: nodeError.code,
                message: nodeError.message,
                nodeId: currentNode.id,
                recoverable: nodeError.recoverable,
              });
              await onProgress?.(state, failedRecord);
              nodeSkippedOnFailure = true;
              break;
            }

            state = failWorkflowExecution(state, {
              code: nodeError.code,
              message: nodeError.message,
              nodeId: currentNode.id,
              recoverable: nodeError.recoverable,
            });
            await onProgress?.(state, failedRecord);
            return state;
          }

          const mappedOutput =
            result.status === "completed" && result.output !== undefined
              ? this.mapNodeOutput(
                  workflow,
                  currentNode,
                  context,
                  state,
                  result.output,
                  previousNodeId,
                )
              : result.output;

          const finishedRecord: NodeExecutionRecord = {
            ...runningRecord,
            status: result.status,
            ...(mappedOutput !== undefined ? { output: mappedOutput } : {}),
            ...(result.error
              ? {
                  error: {
                    ...result.error,
                    nodeId: currentNode.id,
                    occurredAt: now,
                  },
                }
              : {}),
            completedAt: now,
          };

          state = updateWorkflowExecutionProgress(state, finishedRecord);
          await onProgress?.(state, finishedRecord);
          completedResult = result;
          break;
        }

        if (nodeSkippedOnFailure) {
          previousNodeId = currentNode.id;
          currentNode = getNextWorkflowNode(workflow, currentNode.id);
          continue;
        }

        if (!completedResult) {
          break;
        }

        if (completedResult.status === "awaiting_approval") {
          if (!completedResult.pendingApproval) {
            return failWorkflowExecution(state, {
              code: "MISSING_PENDING_APPROVAL",
              message: "Node requested approval without approval details.",
              nodeId: currentNode.id,
              recoverable: false,
            });
          }

          let pendingApproval: PendingWorkflowApproval;

          if (currentNode.type === "ai_agent") {
            if (!completedResult.pendingApproval.threadId) {
              return failWorkflowExecution(state, {
                code: "MISSING_AGENT_THREAD_ID",
                message: "AI Agent approval is missing its thread ID.",
                nodeId: currentNode.id,
                recoverable: false,
              });
            }

            pendingApproval = {
              source: "ai_agent",
              approvalId: completedResult.pendingApproval.approvalId,
              nodeId: currentNode.id,
              toolCallId: completedResult.pendingApproval.toolCallId,
              threadId: completedResult.pendingApproval.threadId,
            };
          } else if (currentNode.type === "action") {
            pendingApproval = {
              source: "action",
              approvalId: completedResult.pendingApproval.approvalId,
              nodeId: currentNode.id,
              toolCallId: completedResult.pendingApproval.toolCallId,
            };
          } else if (currentNode.type === "approval") {
            pendingApproval = {
              source: "approval",
              approvalId: completedResult.pendingApproval.approvalId,
              nodeId: currentNode.id,
              toolCallId: completedResult.pendingApproval.toolCallId,
            };
          } else {
            return failWorkflowExecution(state, {
              code: "UNSUPPORTED_APPROVAL_NODE",
              message: "This node type cannot request approval.",
              nodeId: currentNode.id,
              recoverable: false,
            });
          }

          state = {
            ...transitionWorkflowExecution(state, "awaiting_approval"),
            pendingApproval,
          };
          await onProgress?.(state);
          return state;
        }

        if (completedResult.status === "waiting_for_clarification") {
          state = transitionWorkflowExecution(
            state,
            "waiting_for_clarification",
          );
          await onProgress?.(state);
          return state;
        }

        previousNodeId = currentNode.id;

        if (currentNode.type === "condition") {
          if (
            completedResult.branch !== "true" &&
            completedResult.branch !== "false"
          ) {
            return failWorkflowExecution(state, {
              code: "INVALID_CONDITION_BRANCH",
              message: "Condition node did not return a valid branch.",
              nodeId: currentNode.id,
              recoverable: false,
            });
          }

          currentNode = getNextWorkflowNodeForBranch(
            workflow,
            currentNode.id,
            completedResult.branch,
          );
        } else {
          currentNode = getNextWorkflowNode(workflow, currentNode.id);
        }
      }

      const completedState = completeWorkflowExecution(state);
      await onProgress?.(completedState);
      return completedState;
    } catch (error) {
      const failedState = failWorkflowExecution(state, {
        code: "WORKFLOW_EXECUTION_FAILED",
        message:
          error instanceof Error
            ? error.message
            : "Workflow execution failed.",
        nodeId: state.currentNodeId ?? undefined,
        recoverable: false,
      });
      await onProgress?.(failedState);
      return failedState;
    }
  }

  async start(
    input: StartWorkflowExecutionInput,
  ): Promise<WorkflowExecutionState> {
    const state = startWorkflowExecution(input.state);
    await input.onProgress?.(state);

    return this.executeNodes(
      input.workflow,
      input.context,
      state,
      getFirstWorkflowNode(input.workflow),
      undefined,
      input.triggerInput,
      input.onProgress,
      false,
    );
  }

  async recover(
    input: RecoverWorkflowExecutionInput,
  ): Promise<WorkflowExecutionState> {
    const { workflow, context } = input;

    if (
      input.state.workflowId !== workflow.id ||
      input.state.workflowVersion !== workflow.version ||
      input.state.userId !== context.userId ||
      input.state.executionId !== context.executionId ||
      input.state.workflowId !== context.workflowId ||
      input.state.workflowVersion !== context.workflowVersion
    ) {
      throw new Error("Workflow execution context does not match.");
    }

    const state = recoverWorkflowExecution(input.state);
    await input.onProgress?.(state);

    const startNode = state.currentNodeId
      ? workflow.nodes.find((node) => node.id === state.currentNodeId) ??
        getFirstWorkflowNode(workflow)
      : getFirstWorkflowNode(workflow);

    const previousNodeId = getPreviousNodeId(workflow, startNode.id);

    return this.executeNodes(
      workflow,
      context,
      state,
      startNode,
      previousNodeId,
      input.triggerInput,
      input.onProgress,
      true,
    );
  }

  async resume(
    input: ResumeWorkflowExecutionInput,
  ): Promise<WorkflowExecutionState> {
    const { state, workflow, context, approvalId, onProgress } = input;
    const pending = state.pendingApproval;

    if (
      state.status !== "awaiting_approval" ||
      !pending ||
      pending.approvalId !== approvalId
    ) {
      throw new Error("No matching pending workflow approval was found.");
    }

    validateResumeContext(input);

    if (!(await validatePendingApproval(pending, context))) {
      throw new Error("The approval is not approved or is no longer valid.");
    }

    if (pending.source === "approval") {
      return this.resumeApprovalNode(
        workflow,
        context,
        state,
        pending,
        approvalId,
        onProgress,
      );
    }

    if (pending.source === "ai_agent") {
      return this.resumeAIAgentNode(
        workflow,
        context,
        state,
        pending,
        approvalId,
        onProgress,
      );
    }

    return this.resumeActionNode(
      workflow,
      context,
      state,
      pending,
      approvalId,
      onProgress,
    );
  }

  private async resumeApprovalNode(
    workflow: StartWorkflowExecutionInput["workflow"],
    context: WorkflowExecutionContext,
    state: WorkflowExecutionState,
    pending: Extract<PendingWorkflowApproval, { source: "approval" }>,
    approvalId: string,
    onProgress?: WorkflowProgressCallback,
  ): Promise<WorkflowExecutionState> {
    const node = workflow.nodes.find(
      (item) => item.id === pending.nodeId,
    );

    if (!node || node.type !== "approval") {
      throw new Error("The approved Approval node was not found.");
    }

    const previousRecord = getNodeExecutionRecord(state, node.id);

    if (previousRecord.status !== "awaiting_approval") {
      throw new Error("The Approval node is not awaiting approval.");
    }

    let nextState = transitionWorkflowExecution(state, "running");

    nextState = {
      ...nextState,
      pendingApproval: null,
    };

    const rawOutput = {
      approvalId,
      toolCallId: pending.toolCallId,
      status: "approved" as const,
    };

    const mappedOutput = this.mapNodeOutput(
      workflow,
      node,
      context,
      nextState,
      rawOutput,
      getPreviousNodeId(workflow, node.id),
    );

    const completedApprovalRecord: NodeExecutionRecord = {
      ...previousRecord,
      status: "completed",
      output: mappedOutput,
      completedAt: new Date().toISOString(),
      error: undefined,
    };

    nextState = updateWorkflowExecutionProgress(
      nextState,
      completedApprovalRecord,
    );
    await onProgress?.(nextState, completedApprovalRecord);

    return this.executeNodes(
      workflow,
      context,
      nextState,
      getNextWorkflowNode(workflow, node.id),
      node.id,
      undefined,
      onProgress,
    );
  }

  private async resumeAIAgentNode(
    workflow: StartWorkflowExecutionInput["workflow"],
    context: WorkflowExecutionContext,
    state: WorkflowExecutionState,
    pending: Extract<PendingWorkflowApproval, { source: "ai_agent" }>,
    approvalId: string,
    onProgress?: WorkflowProgressCallback,
  ): Promise<WorkflowExecutionState> {
    const node = workflow.nodes.find(
      (item) => item.id === pending.nodeId,
    );

    if (!node || node.type !== "ai_agent") {
      throw new Error("The approved AI Agent node was not found.");
    }

    const previousRecord = getNodeExecutionRecord(state, node.id);

    if (previousRecord.status !== "awaiting_approval") {
      throw new Error("The AI Agent node is not awaiting approval.");
    }

    try {
      const resumedState = await resumeAgentExecution(
        pending.threadId,
        approvalId,
        true,
      );

      let nextState = transitionWorkflowExecution(state, "running");

      nextState = {
        ...nextState,
        pendingApproval: null,
      };

      const completedAt = new Date().toISOString();

      if (resumedState.status === "awaiting_approval") {
        if (
          !resumedState.pendingApprovalId ||
          !resumedState.pendingToolCall
        ) {
          return failWorkflowExecution(nextState, {
            code: "AI_AGENT_MISSING_APPROVAL",
            message: "The resumed agent is missing approval details.",
            nodeId: node.id,
            recoverable: false,
          });
        }

        nextState = updateWorkflowExecutionProgress(nextState, {
          ...previousRecord,
          status: "awaiting_approval",
          attempts: previousRecord.attempts + 1,
          completedAt: undefined,
          error: undefined,
        });

        nextState = transitionWorkflowExecution(
          nextState,
          "awaiting_approval",
        );

        return {
          ...nextState,
          pendingApproval: {
            source: "ai_agent",
            approvalId: resumedState.pendingApprovalId,
            nodeId: node.id,
            toolCallId: resumedState.pendingToolCall.id,
            threadId: pending.threadId,
          },
        };
      }

      if (resumedState.status === "waiting_for_clarification") {
        nextState = updateWorkflowExecutionProgress(nextState, {
          ...previousRecord,
          status: "waiting_for_clarification",
          attempts: previousRecord.attempts + 1,
          completedAt,
          error: undefined,
        });

        return transitionWorkflowExecution(
          nextState,
          "waiting_for_clarification",
        );
      }

      const output = AIAgentNodeOutputSchema.safeParse({
        finalResponse: resumedState.finalResponse,
        status: resumedState.status,
        threadId: pending.threadId,
      });

      if (!output.success) {
        return failWorkflowExecution(nextState, {
          code: "INVALID_AI_AGENT_OUTPUT",
          message: output.error.message,
          nodeId: node.id,
          recoverable: false,
        });
      }

      if (resumedState.status !== "completed") {
        return failWorkflowExecution(nextState, {
          code: "AI_AGENT_RESUME_FAILED",
          message:
            resumedState.finalResponse ||
            `The AI Agent finished with status "${resumedState.status}".`,
          nodeId: node.id,
          recoverable: false,
        });
      }

      const mappedOutput = this.mapNodeOutput(
        workflow,
        node,
        context,
        nextState,
        output.data,
        getPreviousNodeId(workflow, node.id),
      );

      const completedAgentRecord: NodeExecutionRecord = {
        ...previousRecord,
        status: "completed",
        output: mappedOutput,
        attempts: previousRecord.attempts + 1,
        completedAt,
        error: undefined,
      };

      nextState = updateWorkflowExecutionProgress(
        nextState,
        completedAgentRecord,
      );
      await onProgress?.(nextState, completedAgentRecord);

      return this.executeNodes(
        workflow,
        context,
        nextState,
        getNextWorkflowNode(workflow, node.id),
        node.id,
        undefined,
        onProgress,
      );
    } catch (error) {
      return failWorkflowExecution(state, {
        code: "AI_AGENT_RESUME_FAILED",
        message:
          error instanceof Error
            ? error.message
            : "AI Agent resume failed.",
        nodeId: node.id,
        recoverable: false,
      });
    }
  }

  private async resumeActionNode(
    workflow: StartWorkflowExecutionInput["workflow"],
    context: WorkflowExecutionContext,
    state: WorkflowExecutionState,
    pending: Extract<PendingWorkflowApproval, { source: "action" }>,
    approvalId: string,
    onProgress?: WorkflowProgressCallback,
  ): Promise<WorkflowExecutionState> {
    const node = workflow.nodes.find(
      (item) => item.id === pending.nodeId,
    );

    if (!node || node.type !== "action") {
      throw new Error("The approved Action node was not found.");
    }

    const previousRecord = getNodeExecutionRecord(state, node.id);

    if (previousRecord.status !== "awaiting_approval") {
      throw new Error("The Action node is not awaiting approval.");
    }

    if (
      !previousRecord.input ||
      typeof previousRecord.input !== "object"
    ) {
      throw new Error("The original Action node input is missing.");
    }

    let nextState = transitionWorkflowExecution(state, "running");

    nextState = {
      ...nextState,
      pendingApproval: null,
    };

    const nodeInput = {
      ...(previousRecord.input as Record<string, unknown>),
      approvalId,
      toolCallId: pending.toolCallId,
    };

    const startedAt = new Date().toISOString();

    nextState = updateWorkflowExecutionProgress(nextState, {
      ...previousRecord,
      status: "running",
      input: nodeInput,
      attempts: previousRecord.attempts + 1,
      startedAt,
      completedAt: undefined,
      output: undefined,
      error: undefined,
    });

    try {
      const result = await this.registry.get("action").execute(
        node,
        nodeInput,
        context,
      );

      const completedAt = new Date().toISOString();

      const mappedOutput =
        result.status === "completed" &&
        result.output !== undefined
          ? this.mapNodeOutput(
              workflow,
              node,
              context,
              nextState,
              result.output,
              getPreviousNodeId(workflow, node.id),
            )
          : result.output;

      nextState = updateWorkflowExecutionProgress(nextState, {
        ...getNodeExecutionRecord(nextState, node.id),
        status: result.status,
        ...(mappedOutput !== undefined
          ? { output: mappedOutput }
          : {}),
        ...(result.error
          ? {
              error: {
                ...result.error,
                nodeId: node.id,
                occurredAt: completedAt,
              },
            }
          : {}),
        completedAt,
      });

      if (result.status === "failed") {
        return failWorkflowExecution(nextState, {
          code: result.error?.code ?? "NODE_EXECUTION_FAILED",
          message: result.error?.message ?? "Action execution failed.",
          nodeId: node.id,
          recoverable: result.error?.recoverable ?? false,
        });
      }

      if (result.status !== "completed") {
        return failWorkflowExecution(nextState, {
          code: "UNEXPECTED_ACTION_RESUME_STATUS",
          message: "The resumed Action node did not complete.",
          nodeId: node.id,
          recoverable: false,
        });
      }

      await onProgress?.(
        nextState,
        getNodeExecutionRecord(nextState, node.id),
      );

      return this.executeNodes(
        workflow,
        context,
        nextState,
        getNextWorkflowNode(workflow, node.id),
        node.id,
        undefined,
        onProgress,
      );
    } catch (error) {
      return failWorkflowExecution(nextState, {
        code: "ACTION_RESUME_FAILED",
        message:
          error instanceof Error
            ? error.message
            : "Action resume failed.",
        nodeId: node.id,
        recoverable: false,
      });
    }
  }

  async cancel(
    state: WorkflowExecutionState,
  ): Promise<WorkflowExecutionState> {
    if (
      state.status === "completed" ||
      state.status === "failed" ||
      state.status === "cancelled"
    ) {
      throw new Error(
        `Cannot cancel a workflow execution with status "${state.status}".`,
      );
    }

    const cancelled = transitionWorkflowExecution(
      state,
      "cancelled",
    );

    return {
      ...cancelled,
      currentNodeId: null,
      pendingApproval: null,
    };
  }
}
