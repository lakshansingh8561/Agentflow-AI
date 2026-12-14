import { WorkflowDefinitionSchema } from "./workflow.schema";
import type { WorkflowDefinition } from "./workflow.types";

export interface WorkflowValidationIssue {
  severity: "error" | "warning";
  code: string;
  message: string;
  nodeId?: string;
  edgeId?: string;
  field?: string;
}

export interface WorkflowValidationResult {
  valid: boolean;
  errors: WorkflowValidationIssue[];
  warnings: WorkflowValidationIssue[];
}

function detectCycle(workflow: WorkflowDefinition): boolean {
  const adjacency = new Map<string, string[]>();

  for (const node of workflow.nodes) {
    adjacency.set(node.id, []);
  }

  for (const edge of workflow.edges) {
    const targets = adjacency.get(edge.source);
    if (targets) {
      targets.push(edge.target);
    }
  }

  const state = new Map<string, "visiting" | "visited">();

  function dfs(nodeId: string): boolean {
    const current = state.get(nodeId);
    if (current === "visiting") {
      return true;
    }
    if (current === "visited") {
      return false;
    }

    state.set(nodeId, "visiting");
    for (const next of adjacency.get(nodeId) ?? []) {
      if (dfs(next)) {
        return true;
      }
    }
    state.set(nodeId, "visited");
    return false;
  }

  for (const node of workflow.nodes) {
    if (!state.has(node.id) && dfs(node.id)) {
      return true;
    }
  }

  return false;
}

/**
 * Validates a workflow definition against both Zod schemas and
 * Phase 4 execution graph invariants (start node, branching, cycles, reachability).
 *
 * Safe to run on both client and server.
 */
export function validateWorkflowDefinition(
  input: unknown,
): WorkflowValidationResult {
  const errors: WorkflowValidationIssue[] = [];
  const warnings: WorkflowValidationIssue[] = [];

  const parsed = WorkflowDefinitionSchema.safeParse(input);

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const path = issue.path;
      let nodeId: string | undefined;
      let edgeId: string | undefined;

      if (
        path[0] === "nodes" &&
        typeof path[1] === "number" &&
        typeof input === "object" &&
        input !== null &&
        "nodes" in input &&
        Array.isArray((input as { nodes: unknown[] }).nodes)
      ) {
        const rawNode = (input as { nodes: Array<{ id?: unknown }> }).nodes[
          path[1]
        ];
        if (rawNode && typeof rawNode.id === "string") {
          nodeId = rawNode.id;
        }
      }

      if (
        path[0] === "edges" &&
        typeof path[1] === "number" &&
        typeof input === "object" &&
        input !== null &&
        "edges" in input &&
        Array.isArray((input as { edges: unknown[] }).edges)
      ) {
        const rawEdge = (input as { edges: Array<{ id?: unknown }> }).edges[
          path[1]
        ];
        if (rawEdge && typeof rawEdge.id === "string") {
          edgeId = rawEdge.id;
        }
      }

      errors.push({
        severity: "error",
        code: "SCHEMA_VALIDATION_ERROR",
        message: issue.message,
        ...(nodeId ? { nodeId } : {}),
        ...(edgeId ? { edgeId } : {}),
        ...(path.length > 0 ? { field: path.map(String).join(".") } : {}),
      });
    }

    return {
      valid: false,
      errors,
      warnings,
    };
  }

  const workflow = parsed.data;

  if (workflow.nodes.length === 0) {
    errors.push({
      severity: "error",
      code: "EMPTY_WORKFLOW",
      message: "Workflow must contain at least one node.",
    });

    return { valid: false, errors, warnings };
  }

  const incomingCount = new Map<string, number>();
  const outgoingEdges = new Map<string, typeof workflow.edges>();

  for (const node of workflow.nodes) {
    incomingCount.set(node.id, 0);
    outgoingEdges.set(node.id, []);
  }

  for (const edge of workflow.edges) {
    incomingCount.set(edge.target, (incomingCount.get(edge.target) ?? 0) + 1);
    outgoingEdges.get(edge.source)?.push(edge);
  }

  const startNodes = workflow.nodes.filter(
    (node) => (incomingCount.get(node.id) ?? 0) === 0,
  );

  if (startNodes.length === 0) {
    errors.push({
      severity: "error",
      code: "NO_START_NODE",
      message:
        "Workflow must have a starting trigger node with no incoming connections.",
    });
  } else if (startNodes.length > 1) {
    for (const extra of startNodes) {
      if (extra.type !== "trigger") {
        errors.push({
          severity: "error",
          code: "DISCONNECTED_NODE",
          nodeId: extra.id,
          message: `Node "${extra.name}" has no incoming connections. Connect an upstream node to its top handle.`,
        });
      }
    }

    const triggerStarts = startNodes.filter((n) => n.type === "trigger");
    if (triggerStarts.length > 1) {
      errors.push({
        severity: "error",
        code: "MULTIPLE_TRIGGERS",
        message: "Workflow can only have one starting Trigger node.",
      });
    } else if (triggerStarts.length === 0) {
      errors.push({
        severity: "error",
        code: "MISSING_TRIGGER_START",
        message: "Workflow must start with a Trigger node.",
      });
    }
  } else if (startNodes[0].type !== "trigger") {
    errors.push({
      severity: "error",
      code: "START_NODE_NOT_TRIGGER",
      nodeId: startNodes[0].id,
      message: `Starting node "${startNodes[0].name}" must be a Trigger node.`,
    });
  }

  for (const node of workflow.nodes) {
    const outgoing = outgoingEdges.get(node.id) ?? [];

    if (node.type === "condition") {
      if (outgoing.length === 0) {
        warnings.push({
          severity: "warning",
          code: "CONDITION_NO_BRANCHES",
          nodeId: node.id,
          message: `Condition node "${node.name}" has no outgoing branches.`,
        });
      }

      let trueCount = 0;
      let falseCount = 0;

      for (const edge of outgoing) {
        if (edge.sourceHandle === "true") {
          trueCount += 1;
        } else if (edge.sourceHandle === "false") {
          falseCount += 1;
        } else {
          errors.push({
            severity: "error",
            code: "INVALID_CONDITION_HANDLE",
            nodeId: node.id,
            edgeId: edge.id,
            message: `Condition edge from "${node.name}" must use the "true" or "false" handle.`,
          });
        }
      }

      if (trueCount > 1) {
        errors.push({
          severity: "error",
          code: "DUPLICATE_TRUE_BRANCH",
          nodeId: node.id,
          message: `Condition node "${node.name}" cannot have multiple "true" branches.`,
        });
      }

      if (falseCount > 1) {
        errors.push({
          severity: "error",
          code: "DUPLICATE_FALSE_BRANCH",
          nodeId: node.id,
          message: `Condition node "${node.name}" cannot have multiple "false" branches.`,
        });
      }

      if (outgoing.length > 0 && (trueCount === 0 || falseCount === 0)) {
        warnings.push({
          severity: "warning",
          code: "PARTIAL_CONDITION_BRANCHES",
          nodeId: node.id,
          message: `Condition node "${node.name}" is missing a "${trueCount === 0 ? "true" : "false"}" branch.`,
        });
      }
    } else if (outgoing.length > 1) {
      errors.push({
        severity: "error",
        code: "MULTIPLE_OUTGOING_EDGES",
        nodeId: node.id,
        message: `Node "${node.name}" (${node.type}) can have at most one outgoing connection.`,
      });
    }
  }

  if (detectCycle(workflow)) {
    errors.push({
      severity: "error",
      code: "CYCLE_DETECTED",
      message: "Workflow graph contains a cycle. Cycles are not supported.",
    });
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}
