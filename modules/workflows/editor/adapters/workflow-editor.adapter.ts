import type {
  WorkflowDefinition,
  WorkflowEdge,
  WorkflowNode,
} from "@/modules/workflows/definitions/workflow.types";

import type {
  WorkflowCanvasEdge,
  WorkflowCanvasNode,
  WorkflowMetadataState,
} from "../types/editor.types";

function getAutoPosition(index: number): { x: number; y: number } {
  return {
    x: 240,
    y: 80 + index * 160,
  };
}

function formatEdgeStyle(sourceHandle?: string) {
  if (sourceHandle === "true") {
    return {
      label: "True",
      style: { stroke: "#16a34a", strokeWidth: 2 },
      labelStyle: { fill: "#15803d", fontWeight: 600, fontSize: 11 },
    };
  }

  if (sourceHandle === "false") {
    return {
      label: "False",
      style: { stroke: "#dc2626", strokeWidth: 2 },
      labelStyle: { fill: "#b91c1c", fontWeight: 600, fontSize: 11 },
    };
  }

  return {
    style: { stroke: "#64748b", strokeWidth: 2 },
  };
}

/**
 * Converts a Phase 4 WorkflowDefinition into React Flow nodes and edges.
 */
export function toReactFlowGraph(workflow: WorkflowDefinition): {
  metadata: WorkflowMetadataState;
  nodes: WorkflowCanvasNode[];
  edges: WorkflowCanvasEdge[];
} {
  const nodes: WorkflowCanvasNode[] = workflow.nodes.map((node, index) => ({
    id: node.id,
    type: node.type,
    position: node.position ?? getAutoPosition(index),
    data: {
      label: node.name,
      nodeType: node.type,
      config: node.config,
      ...(node.inputMapping ? { inputMapping: node.inputMapping } : {}),
      ...(node.outputMapping ? { outputMapping: node.outputMapping } : {}),
      ...(node.retryPolicy ? { retryPolicy: node.retryPolicy } : {}),
      ...(node.idempotent !== undefined ? { idempotent: node.idempotent } : {}),
      ...(node.nonIdempotentPolicy
        ? { nonIdempotentPolicy: node.nonIdempotentPolicy }
        : {}),
    },
  }));

  const edges: WorkflowCanvasEdge[] = workflow.edges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    ...(edge.sourceHandle ? { sourceHandle: edge.sourceHandle } : {}),
    ...(edge.targetHandle ? { targetHandle: edge.targetHandle } : {}),
    ...formatEdgeStyle(edge.sourceHandle),
  }));

  return {
    metadata: {
      id: workflow.id,
      name: workflow.name,
      ...(workflow.description ? { description: workflow.description } : {}),
      version: workflow.version,
      status: workflow.status,
      settings: workflow.settings ?? {},
    },
    nodes,
    edges,
  };
}

/**
 * Converts React Flow canvas state back into a Phase 4 WorkflowDefinition.
 */
export function toWorkflowDefinition(params: {
  metadata: WorkflowMetadataState;
  nodes: WorkflowCanvasNode[];
  edges: WorkflowCanvasEdge[];
}): WorkflowDefinition {
  const { metadata, nodes, edges } = params;

  const workflowNodes: WorkflowNode[] = nodes.map((node) => {
    const base = {
      id: node.id,
      name: node.data.label.trim() || node.id,
      position: {
        x: Math.round(node.position.x),
        y: Math.round(node.position.y),
      },
      ...(node.data.inputMapping &&
      Object.keys(node.data.inputMapping).length > 0
        ? { inputMapping: node.data.inputMapping }
        : {}),
      ...(node.data.outputMapping &&
      Object.keys(node.data.outputMapping).length > 0
        ? { outputMapping: node.data.outputMapping }
        : {}),
      ...(node.data.retryPolicy ? { retryPolicy: node.data.retryPolicy } : {}),
      ...(node.data.idempotent !== undefined
        ? { idempotent: node.data.idempotent }
        : {}),
      ...(node.data.nonIdempotentPolicy
        ? { nonIdempotentPolicy: node.data.nonIdempotentPolicy }
        : {}),
    };

    return {
      ...base,
      type: node.data.nodeType,
      config: node.data.config,
    } as WorkflowNode;
  });

  const workflowEdges: WorkflowEdge[] = edges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    ...(edge.sourceHandle ? { sourceHandle: edge.sourceHandle } : {}),
    ...(edge.targetHandle ? { targetHandle: edge.targetHandle } : {}),
  }));

  return {
    id: metadata.id,
    name: metadata.name.trim() || "Untitled Workflow",
    ...(metadata.description && metadata.description.trim().length > 0
      ? { description: metadata.description.trim() }
      : {}),
    version: metadata.version,
    status: metadata.status,
    nodes: workflowNodes,
    edges: workflowEdges,
    settings: metadata.settings ?? {},
  };
}
