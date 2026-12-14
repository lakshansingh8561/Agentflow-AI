
import type {
  WorkflowDefinition,
  WorkflowNode,
} from "@/modules/workflows/definitions/workflow.types";
import type { WorkflowExecutionContext } from "@/modules/workflows/execution/execution.context";
import type { WorkflowExecutionState } from "@/modules/workflows/execution/execution.types";

export interface MapWorkflowNodeInputOptions {
  workflow: WorkflowDefinition;
  node: WorkflowNode;
  context: WorkflowExecutionContext;
  state: WorkflowExecutionState;
  triggerInput?: unknown;
  previousNodeId?: string;
}

type DataRecord = Record<string, unknown>;

const TEMPLATE_PATTERN = /^{{\s*([^{}]+?)\s*}}$/;
const TEMPLATE_GLOBAL_PATTERN = /{{\s*([^{}]+?)\s*}}/g;

const BLOCKED_PATH_SEGMENTS = new Set([
  "__proto__",
  "prototype",
  "constructor",
]);

function isRecord(value: unknown): value is DataRecord {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
}

function getPreviousOutput(
  state: WorkflowExecutionState,
  previousNodeId?: string,
): unknown {
  if (!previousNodeId) {
    return undefined;
  }

  return state.nodeOutputs[previousNodeId];
}

function getTriggerOutput(
  workflow: WorkflowDefinition,
  state: WorkflowExecutionState,
): unknown {
  const triggerNode = workflow.nodes.find(
    (node) => node.type === "trigger",
  );

  if (!triggerNode) {
    return undefined;
  }

  const output = state.nodeOutputs[triggerNode.id];

  if (output === undefined) {
    return undefined;
  }

  if (isRecord(output) && "payload" in output) {
    return output.payload;
  }

  return output;
}

function resolvePath(
  source: unknown,
  path: string,
  reference: string,
): unknown {
  const segments = path.split(".");
  let current: unknown = source;

  for (const segment of segments) {
    if (
      !segment ||
      BLOCKED_PATH_SEGMENTS.has(segment) ||
      !isRecord(current) ||
      !Object.prototype.hasOwnProperty.call(current, segment)
    ) {
      throw new Error(
        `Workflow mapping reference "${reference}" could not be resolved.`,
      );
    }

    current = current[segment];
  }

  return current;
}

function resolveReference(
  reference: string,
  sources: DataRecord,
): unknown {
  const normalizedReference = reference.trim();
  const separatorIndex = normalizedReference.indexOf(".");

  if (separatorIndex === -1) {
    throw new Error(
      `Invalid workflow mapping reference "${reference}". Use a supported source such as variables, trigger, previous, nodes, or output.`,
    );
  }

  const sourceName = normalizedReference.slice(0, separatorIndex);
  const path = normalizedReference.slice(separatorIndex + 1);

  if (!Object.prototype.hasOwnProperty.call(sources, sourceName)) {
    throw new Error(
      `Unsupported workflow mapping source "${sourceName}".`,
    );
  }

  return resolvePath(
    sources[sourceName],
    path,
    normalizedReference,
  );
}

function stringifyTemplateValue(value: unknown): string {
  if (value === null || value === undefined) {
    return String(value);
  }

  if (typeof value === "object") {
    return JSON.stringify(value);
  }

  return String(value);
}

function resolveMappingValue(
  value: unknown,
  sources: DataRecord,
): unknown {
  if (typeof value === "string") {
    const exactMatch = value.match(TEMPLATE_PATTERN);

    if (exactMatch) {
      return resolveReference(exactMatch[1], sources);
    }

    return value.replace(
      TEMPLATE_GLOBAL_PATTERN,
      (_match, reference: string) =>
        stringifyTemplateValue(
          resolveReference(reference, sources),
        ),
    );
  }

  if (Array.isArray(value)) {
    return value.map((item) =>
      resolveMappingValue(item, sources),
    );
  }

  if (isRecord(value)) {
    const resolved: DataRecord = {};

    for (const [key, nestedValue] of Object.entries(value)) {
      resolved[key] = resolveMappingValue(
        nestedValue,
        sources,
      );
    }

    return resolved;
  }

  return value;
}

function createMappingSources(
  workflow: WorkflowDefinition,
  context: WorkflowExecutionContext,
  state: WorkflowExecutionState,
  previousOutput: unknown,
  output?: unknown,
  currentNode?: WorkflowNode,
): DataRecord {
  const triggerOutput =
    currentNode?.type === "trigger" && output !== undefined
      ? isRecord(output) && "payload" in output
        ? output.payload
        : output
      : getTriggerOutput(workflow, state);

  return {
    variables: context.variables,
    trigger: triggerOutput,
    previous: previousOutput,
    nodes: state.nodeOutputs,
    output,
  };
}

function resolveNodeInputMapping(
  node: WorkflowNode,
  workflow: WorkflowDefinition,
  context: WorkflowExecutionContext,
  state: WorkflowExecutionState,
  previousOutput: unknown,
): DataRecord {
  if (!node.inputMapping) {
    return {};
  }

  const sources = createMappingSources(
    workflow,
    context,
    state,
    previousOutput,
  );

  const resolved: DataRecord = {};

  for (const [key, value] of Object.entries(node.inputMapping)) {
    resolved[key] = resolveMappingValue(value, sources);
  }

  return resolved;
}

/**
 * Resolves the configured output mapping for a completed node.
 * Without outputMapping, the original executor output is preserved.
 */
export function mapWorkflowNodeOutput(
  options: {
    workflow: WorkflowDefinition;
    node: WorkflowNode;
    context: WorkflowExecutionContext;
    state: WorkflowExecutionState;
    previousNodeId?: string;
    output: unknown;
  },
): unknown {
  const {
    workflow,
    node,
    context,
    state,
    previousNodeId,
    output,
  } = options;

  if (!node.outputMapping) {
    return output;
  }

  const previousOutput = getPreviousOutput(
    state,
    previousNodeId,
  );

  const sources = createMappingSources(
    workflow,
    context,
    state,
    previousOutput,
    output,
    node,
  );

  const mappedOutput: DataRecord = {};

  for (const [key, value] of Object.entries(node.outputMapping)) {
    mappedOutput[key] = resolveMappingValue(value, sources);
  }

  return mappedOutput;
}

/**
 * Maps workflow execution data into the input contract
 * expected by each supported node executor.
 *
 * Supported references:
 * {{variables.customerId}}
 * {{trigger.customer.name}}
 * {{previous.priority}}
 * {{nodes.agent-1.finalResponse}}
 */
export function mapWorkflowNodeInput(
  options: MapWorkflowNodeInputOptions,
): unknown {
  const {
    workflow,
    node,
    context,
    state,
    triggerInput,
    previousNodeId,
  } = options;

  const previousOutput = getPreviousOutput(
    state,
    previousNodeId,
  );

  if (node.type === "trigger") {
    if (triggerInput === undefined) {
      throw new Error(
        "Trigger input is required to execute a trigger node.",
      );
    }

    return triggerInput;
  }

  const mappedInput = resolveNodeInputMapping(
    node,
    workflow,
    context,
    state,
    previousOutput,
  );

  switch (node.type) {
    case "ai_agent":
      return {
        userId: context.userId,
        conversationId: context.conversationId,
        threadId:
          context.threadId ?? `${context.executionId}:${node.id}`,
        variables: {
          ...context.variables,
          ...mappedInput,
          nodes: state.nodeOutputs,
          ...(previousOutput !== undefined
            ? { previous: previousOutput }
            : {}),
        },
      };

    case "condition":
      return {
        data: {
          variables: context.variables,
          nodes: state.nodeOutputs,
          ...(previousOutput !== undefined
            ? { previous: previousOutput }
            : {}),
          ...mappedInput,
        },
      };

    case "action": {
      const approval =
        isRecord(previousOutput) &&
        previousOutput.status === "approved" &&
        typeof previousOutput.approvalId === "string" &&
        typeof previousOutput.toolCallId === "string"
          ? {
              approvalId: previousOutput.approvalId,
              toolCallId: previousOutput.toolCallId,
            }
          : {};

      return {
        userId: context.userId,
        conversationId: context.conversationId,
        ...(context.threadId
          ? { threadId: context.threadId }
          : {}),
        ...approval,
        ...mappedInput,
      };
    }

    case "approval": {
      const toolCall =
        mappedInput.toolCall ??
        (isRecord(previousOutput)
          ? previousOutput.toolCall
          : context.variables.toolCall);

      if (!isRecord(toolCall)) {
        throw new Error(
          "Approval node requires a toolCall in the previous node output or workflow variables.",
        );
      }

      return {
        userId: context.userId,
        conversationId: context.conversationId,
        ...(context.threadId
          ? { threadId: context.threadId }
          : {}),
        ...mappedInput,
        toolCall,
      };
    }
  }
}
