import "server-only";

import { randomUUID } from "node:crypto";

import {
  validateWorkflowDefinition,
  type WorkflowValidationResult,
} from "@/modules/workflows/definitions/workflow-validation";
import type {
  WorkflowDefinition,
  WorkflowNode,
} from "@/modules/workflows/definitions/workflow.types";
import type { WorkflowExecutionContext } from "@/modules/workflows/execution/execution.context";
import type { WorkflowExecutionState } from "@/modules/workflows/execution/execution.types";
import { ConditionNodeExecutor } from "@/modules/workflows/nodes/condition/condition.executor";

import { mapWorkflowNodeInput, mapWorkflowNodeOutput } from "./node-input.mapper";
import {
  getFirstWorkflowNode,
  getNextWorkflowNode,
  getNextWorkflowNodeForBranch,
} from "./workflow-graph.service";

export interface DryRunStep {
  nodeId: string;
  nodeName: string;
  nodeType: WorkflowNode["type"];
  status: "simulated" | "evaluated" | "failed";
  input: unknown;
  output: unknown;
  branch?: "true" | "false";
  note?: string;
  error?: string;
}

export interface DryRunWorkflowInput {
  workflow: unknown;
  userId: string;
  triggerInput?: Record<string, unknown>;
  variables?: Record<string, unknown>;
}

export interface DryRunWorkflowResult {
  valid: boolean;
  validation: WorkflowValidationResult;
  steps: DryRunStep[];
  finalOutput: unknown;
  error?: string;
}

const conditionExecutor = new ConditionNodeExecutor();
const MAX_DRY_RUN_STEPS = 100;

export async function dryRunWorkflow(
  input: DryRunWorkflowInput,
): Promise<DryRunWorkflowResult> {
  const validation = validateWorkflowDefinition(input.workflow);

  if (!validation.valid) {
    return {
      valid: false,
      validation,
      steps: [],
      finalOutput: null,
      error: validation.errors[0]?.message ?? "Workflow validation failed.",
    };
  }

  const workflow = input.workflow as WorkflowDefinition;
  const now = new Date().toISOString();
  const executionId = `dry-run-${randomUUID()}`;
  const conversationId = randomUUID();

  const context: WorkflowExecutionContext = {
    executionId,
    workflowId: workflow.id,
    workflowVersion: workflow.version,
    userId: input.userId,
    conversationId,
    threadId: `dry-run-thread-${executionId}`,
    variables: input.variables ?? {},
  };

  const state: WorkflowExecutionState = {
    executionId,
    workflowId: workflow.id,
    workflowVersion: workflow.version,
    userId: input.userId,
    status: "running",
    currentNodeId: null,
    completedNodeIds: [],
    nodeExecutions: [],
    nodeOutputs: {},
    pendingApproval: null,
    errors: [],
    startedAt: now,
    updatedAt: now,
    completedAt: null,
  };

  const steps: DryRunStep[] = [];
  let currentNode: WorkflowNode | null = getFirstWorkflowNode(workflow);
  let previousNodeId: string | undefined;
  let lastOutput: unknown = null;

  while (currentNode && steps.length < MAX_DRY_RUN_STEPS) {
    let mappedInput: unknown;

    try {
      mappedInput = mapWorkflowNodeInput({
        workflow,
        node: currentNode,
        context,
        state,
        triggerInput: input.triggerInput ?? {},
        previousNodeId,
      });
    } catch (error) {
      if (currentNode.type === "approval") {
        mappedInput = {
          userId: context.userId,
          conversationId: context.conversationId,
          toolCall: {
            id: `dry-run-tool-${currentNode.id}`,
            name: currentNode.config.title,
            arguments: {},
          },
        };
      } else {
        const message =
          error instanceof Error ? error.message : "Input mapping failed.";
        steps.push({
          nodeId: currentNode.id,
          nodeName: currentNode.name,
          nodeType: currentNode.type,
          status: "failed",
          input: null,
          output: null,
          error: message,
        });
        return {
          valid: true,
          validation,
          steps,
          finalOutput: null,
          error: message,
        };
      }
    }

    let rawOutput: unknown;
    let branch: "true" | "false" | undefined;
    let status: DryRunStep["status"] = "simulated";
    let note: string | undefined;

    if (currentNode.type === "trigger") {
      rawOutput = {
        eventName:
          currentNode.config.triggerType === "event"
            ? currentNode.config.eventName ?? "event"
            : currentNode.config.triggerType,
        payload: input.triggerInput ?? {},
        triggeredAt: now,
      };
      status = "evaluated";
      note = "Trigger payload initialized from sample input.";
    } else if (currentNode.type === "condition") {
      const result = await conditionExecutor.execute(
        currentNode,
        mappedInput as { data: Record<string, unknown> },
        context,
      );

      if (result.status !== "completed" || !result.output) {
        const message =
          result.status === "failed"
            ? (result.error?.message ?? "Condition evaluation failed.")
            : "Condition evaluation failed.";
        steps.push({
          nodeId: currentNode.id,
          nodeName: currentNode.name,
          nodeType: currentNode.type,
          status: "failed",
          input: mappedInput,
          output: null,
          error: message,
        });
        return {
          valid: true,
          validation,
          steps,
          finalOutput: null,
          error: message,
        };
      }

      rawOutput = result.output;
      branch = result.output.branch;
      status = "evaluated";
      note = `Evaluated rules (${currentNode.config.logic.toUpperCase()}) -> "${branch}" branch.`;
    } else if (currentNode.type === "ai_agent") {
      rawOutput = {
        finalResponse: `[Dry Run] Simulated AI Agent response for: "${currentNode.config.instruction.slice(0, 120)}"`,
        status: "completed",
        threadId: context.threadId ?? "dry-run-thread",
      };
      note = "AI Agent execution simulated (no LLM call made).";
    } else if (currentNode.type === "action") {
      rawOutput = {
        toolCallId: `dry-run-${currentNode.id}`,
        toolName: currentNode.config.toolName,
        success: true,
        result: {
          simulated: true,
          toolName: currentNode.config.toolName,
          arguments: currentNode.config.arguments,
        },
      };
      note = `Action "${currentNode.config.toolName}" simulated (no real business action executed).`;
    } else {
      rawOutput = {
        approvalId: `dry-run-approval-${currentNode.id}`,
        toolCallId: `dry-run-tool-${currentNode.id}`,
        status: "approved",
      };
      note = `Approval "${currentNode.config.title}" simulated as approved.`;
    }

    const mappedOutput = mapWorkflowNodeOutput({
      workflow,
      node: currentNode,
      output: rawOutput,
      context,
      state,
    });

    state.nodeOutputs[currentNode.id] = mappedOutput;
    state.completedNodeIds.push(currentNode.id);
    lastOutput = mappedOutput;

    steps.push({
      nodeId: currentNode.id,
      nodeName: currentNode.name,
      nodeType: currentNode.type,
      status,
      input: mappedInput,
      output: mappedOutput,
      ...(branch ? { branch } : {}),
      ...(note ? { note } : {}),
    });

    previousNodeId = currentNode.id;

    try {
      if (currentNode.type === "condition" && branch) {
        currentNode = getNextWorkflowNodeForBranch(
          workflow,
          currentNode.id,
          branch,
        );
      } else {
        currentNode = getNextWorkflowNode(workflow, currentNode.id);
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Graph traversal failed.";
      return {
        valid: true,
        validation,
        steps,
        finalOutput: lastOutput,
        error: message,
      };
    }
  }

  return {
    valid: true,
    validation,
    steps,
    finalOutput: lastOutput,
  };
}
