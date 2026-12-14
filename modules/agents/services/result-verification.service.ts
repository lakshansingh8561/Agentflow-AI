
import type { TaskPlan } from "@/modules/agents/schemas/task-plan.schema";
import { validateTaskPlanDependencies } from "./task-plan-validator";
import type {
  AgentError,
  AgentToolCall,
  AgentToolResult,
  PlannedToolExecution,
} from "@/modules/agents/types/agent.types";


export type ToolFailureCategory =
  | "timeout"
  | "transient"
  | "invalid_arguments"
  | "unauthorized"
  | "approval_required"
  | "unknown_tool"
  | "invalid_output"
  | "duplicate_execution"
  | "unknown";

export interface ResultVerificationInput {
  plan: TaskPlan | null;
  toolCalls: AgentToolCall[];
  toolResults: AgentToolResult[];
  errors: AgentError[];
  completedStepIds: string[];
  plannedToolExecutions: PlannedToolExecution[];
}

export interface ResultVerificationResult {
  status: "verified" | "incomplete" | "failed" | "invalid_plan";
  isVerified: boolean;
  completedStepIds: string[];
  incompleteStepIds: string[];
  missingToolCallIds: string[];
  failedToolCallIds: string[];
  retryableFailures: Array<{
    toolCallId: string;
    category: ToolFailureCategory;
  }>;
  verificationErrors: string[];
  executionSummary: string;
}

/**
 * Classifies failures conservatively.
 *
 * Authorization, approval, validation, and duplicate-execution
 * failures must never trigger automatic retries.
 */
export function classifyToolFailure(
  error: string,
): ToolFailureCategory {
  const message = error.toLowerCase();

  if (/timeout|timed out|exceeded.*time/.test(message)) {
    return "timeout";
  }

  if (/not authorized|unauthorized|permission denied|access denied/.test(message)) {
    return "unauthorized";
  }

  if (/requires human approval|approval is invalid|approval.*expired/.test(message)) {
    return "approval_required";
  }

  if (/not registered|unknown tool/.test(message)) {
    return "unknown_tool";
  }

  if (/invalid.*(argument|input)|expected|received/.test(message)) {
    return "invalid_arguments";
  }

  if (/unique constraint|duplicate execution/.test(message)) {
    return "duplicate_execution";
  }

  if (/invalid.*output|output.*validation|expected.*received/.test(message)) {
    return "invalid_output";
  }

  if (/network|temporarily unavailable|service unavailable|econnreset|econnrefused|429|502|503|504/.test(message)) {
    return "transient";
  }

  return "unknown";
}

/**
 * Verifies tool-call outcomes against the requested calls and plan.
 *
 * Plan steps are considered complete only when explicitly listed
 * in completedStepIds. Tool results alone cannot prove that every
 * part of a multi-action plan was completed.
 */
export function verifyAgentResults(
  input: ResultVerificationInput,
): ResultVerificationResult {
  const {
    plan,
    toolCalls,
    plannedToolExecutions,
    toolResults,
    errors,
    completedStepIds,
  } = input;

  const verificationErrors: string[] = [];
  const missingToolCallIds: string[] = [];
  const failedToolCallIds: string[] = [];
  const retryableFailures: ResultVerificationResult["retryableFailures"] = [];

  if (!plan) {
    return {
      status: "invalid_plan",
      isVerified: false,
      completedStepIds: [],
      incompleteStepIds: [],
      missingToolCallIds: [],
      failedToolCallIds: [],
      retryableFailures: [],
      verificationErrors: ["No task plan is available for verification."],
      executionSummary: "Execution could not be verified because no task plan exists.",
    };
  }

  const planValidation = validateTaskPlanDependencies(plan);

  if (!planValidation.valid) {
    return {
      status: "invalid_plan",
      isVerified: false,
      completedStepIds: [],
      incompleteStepIds: plan.steps.map((step) => step.id),
      missingToolCallIds: [],
      failedToolCallIds: [],
      retryableFailures: [],
      verificationErrors: planValidation.errors,
      executionSummary: "Execution could not be verified because the task plan is invalid.",
    };
  }

  const callsById = new Map(toolCalls.map((call) => [call.id, call]));
  const resultsById = new Map<string, AgentToolResult>();

  for (const result of toolResults) {
    if (resultsById.has(result.toolCallId)) {
      verificationErrors.push(
        `Duplicate result received for tool call: ${result.toolCallId}`,
      );
      continue;
    }

    resultsById.set(result.toolCallId, result);

    const requestedCall = callsById.get(result.toolCallId);

    if (!requestedCall) {
      verificationErrors.push(
        `Unexpected result received for tool call: ${result.toolCallId}`,
      );
      continue;
    }

    if (requestedCall.name !== result.toolName) {
      verificationErrors.push(
        `Tool name mismatch for tool call: ${result.toolCallId}`,
      );
    }
  }

  for (const call of toolCalls) {
    const result = resultsById.get(call.id);

    if (!result) {
      missingToolCallIds.push(call.id);
      continue;
    }

    if (!result.success) {
      failedToolCallIds.push(call.id);

      const category = classifyToolFailure(
        result.error ?? "Tool execution failed.",
      );

      if (category === "timeout" || category === "transient") {
        retryableFailures.push({
          toolCallId: call.id,
          category,
        });
      }
    }
  }

  // Verify tool results against their specific planned steps.
    const plannedExecutionsByStep = new Map<
      string,
      PlannedToolExecution[]
    >();

    for (const execution of plannedToolExecutions) {
      if (!plan.steps.some((step) => step.id === execution.stepId)) {
        verificationErrors.push(
          `Tool execution references unknown plan step: ${execution.stepId}`,
        );
        continue;
      }

      if (!callsById.has(execution.toolCallId)) {
        verificationErrors.push(
          `Planned execution references unknown tool call: ${execution.toolCallId}`,
        );
        continue;
      }

      const executions =
        plannedExecutionsByStep.get(execution.stepId) ?? [];

      executions.push(execution);
      plannedExecutionsByStep.set(execution.stepId, executions);
    }

    for (const step of plan.steps) {
      const executions = plannedExecutionsByStep.get(step.id) ?? [];

      for (const toolName of step.requiredTools) {
        const matchingExecutions = executions.filter(
          (execution) =>
            callsById.get(execution.toolCallId)?.name === toolName,
        );

        const successfulCount = matchingExecutions.filter(
          (execution) =>
            resultsById.get(execution.toolCallId)?.success === true,
        ).length;

        const requiredCount = step.requiredTools.filter(
          (requiredTool) => requiredTool === toolName,
        ).length;

        if (successfulCount < requiredCount) {
          verificationErrors.push(
            `Plan step "${step.id}" requires ${requiredCount} successful "${toolName}" execution(s), but only ${successfulCount} were received.`,
          );
        }
      }
    }

  const validCompletedStepIds = new Set(
    plan.steps
      .map((step) => step.id)
      .filter((stepId) => completedStepIds.includes(stepId)),
  );

  const incompleteStepIds = plan.steps
    .filter((step) => !validCompletedStepIds.has(step.id))
    .map((step) => step.id);

  for (const stepId of completedStepIds) {
    if (!plan.steps.some((step) => step.id === stepId)) {
      verificationErrors.push(
        `Unknown completed plan step: ${stepId}`,
      );
    }
  }

  for (const step of plan.steps) {
    if (
      validCompletedStepIds.has(step.id) &&
      step.dependsOn.some(
        (dependencyId) => !validCompletedStepIds.has(dependencyId),
      )
    ) {
      verificationErrors.push(
        `Step "${step.id}" is marked complete before its dependencies.`,
      );
    }
  }

  if (errors.length > 0) {
    verificationErrors.push(
      ...errors.map((error) => error.message),
    );
  }

  const isVerified =
    incompleteStepIds.length === 0 &&
    missingToolCallIds.length === 0 &&
    failedToolCallIds.length === 0 &&
    verificationErrors.length === 0;

  const status = isVerified
    ? "verified"
    : retryableFailures.length > 0
      ? "incomplete"
      : "failed";

  const executionSummary = isVerified
    ? `Execution verified: all ${plan.steps.length} planned step(s) are complete and all requested tools succeeded.`
    : `Execution ${status}: ${validCompletedStepIds.size}/${plan.steps.length} planned step(s) complete, ${missingToolCallIds.length} missing tool result(s), ${failedToolCallIds.length} failed tool call(s), and ${verificationErrors.length} verification issue(s).`;

  return {
    status,
    isVerified,
    completedStepIds: [...validCompletedStepIds],
    incompleteStepIds,
    missingToolCallIds,
    failedToolCallIds,
    retryableFailures,
    verificationErrors,
    executionSummary,
  };
}
