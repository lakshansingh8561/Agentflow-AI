import type {
  WorkflowDefinition,
  WorkflowEdge,
  WorkflowNode,
} from "@/modules/workflows/definitions/workflow.types";

/**
 * Returns the first node in a workflow.
 * A first node has no incoming edges.
 */
export function getFirstWorkflowNode(
  workflow: WorkflowDefinition,
): WorkflowNode {
  const incomingNodeIds = new Set(
    workflow.edges.map((edge) => edge.target),
  );

  const firstNode = workflow.nodes.find(
    (node) => !incomingNodeIds.has(node.id),
  );

  if (!firstNode) {
    throw new Error(
      "Workflow does not contain a valid starting node.",
    );
  }

  return firstNode;
}

/**
 * Returns the outgoing edges for a workflow node.
 */
export function getOutgoingWorkflowEdges(
  workflow: WorkflowDefinition,
  nodeId: string,
): WorkflowEdge[] {
  return workflow.edges.filter(
    (edge) => edge.source === nodeId,
  );
}

/**
 * Returns the next connected node in a sequential workflow.
 */
export function getNextWorkflowNode(
  workflow: WorkflowDefinition,
  currentNodeId: string,
): WorkflowNode | null {
  const outgoingEdges = getOutgoingWorkflowEdges(
    workflow,
    currentNodeId,
  );

  if (outgoingEdges.length === 0) {
    return null;
  }

  if (outgoingEdges.length > 1) {
    throw new Error(
      `Node "${currentNodeId}" has multiple outgoing connections. Branch routing is handled separately.`,
    );
  }

  const nextNode = workflow.nodes.find(
    (node) => node.id === outgoingEdges[0].target,
  );

  if (!nextNode) {
    throw new Error(
      `Connected node "${outgoingEdges[0].target}" does not exist.`,
    );
  }

  return nextNode;
}


/**
 * Returns the next node for a conditional branch.
 *
 * Condition edges must use "true" or "false" source handles.
 */
export function getNextWorkflowNodeForBranch(
  workflow: WorkflowDefinition,
  currentNodeId: string,
  branch: "true" | "false",
): WorkflowNode | null {
  const outgoingEdges = getOutgoingWorkflowEdges(
    workflow,
    currentNodeId,
  );

  if (outgoingEdges.length === 0) {
    return null;
  }

  for (const edge of outgoingEdges) {
    if (
      edge.sourceHandle !== "true" &&
      edge.sourceHandle !== "false"
    ) {
      throw new Error(
        `Conditional edge "${edge.id}" must have a "true" or "false" source handle.`,
      );
    }
  }

  const matchingEdges = outgoingEdges.filter(
    (edge) => edge.sourceHandle === branch,
  );

  if (matchingEdges.length === 0) {
    throw new Error(
      `Node "${currentNodeId}" does not have a "${branch}" branch connection.`,
    );
  }

  if (matchingEdges.length > 1) {
    throw new Error(
      `Node "${currentNodeId}" has multiple "${branch}" branch connections.`,
    );
  }

  const nextNode = workflow.nodes.find(
    (node) => node.id === matchingEdges[0].target,
  );

  if (!nextNode) {
    throw new Error(
      `Connected node "${matchingEdges[0].target}" does not exist.`,
    );
  }

  return nextNode;
}
