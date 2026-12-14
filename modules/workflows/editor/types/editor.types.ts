import type { Edge, Node } from "@xyflow/react";

import type {
  WorkflowValidationIssue,
  WorkflowValidationResult,
} from "@/modules/workflows/definitions/workflow-validation";
import type {
  NonIdempotentPolicy,
  WorkflowDefinition,
  WorkflowNode,
  WorkflowNodeType,
  WorkflowRetryPolicy,
  WorkflowSettings,
} from "@/modules/workflows/definitions/workflow.types";

export interface WorkflowCanvasNodeData extends Record<string, unknown> {
  label: string;
  nodeType: WorkflowNodeType;
  config: WorkflowNode["config"];
  inputMapping?: Record<string, unknown>;
  outputMapping?: Record<string, unknown>;
  retryPolicy?: WorkflowRetryPolicy;
  idempotent?: boolean;
  nonIdempotentPolicy?: NonIdempotentPolicy;
  validationErrors?: WorkflowValidationIssue[];
}

export type WorkflowCanvasNode = Node<WorkflowCanvasNodeData, WorkflowNodeType>;
export type WorkflowCanvasEdge = Edge;

export interface WorkflowMetadataState {
  id: string;
  name: string;
  description?: string;
  version: number;
  status: WorkflowDefinition["status"];
  settings: WorkflowSettings;
}

export interface EditorValidationState extends WorkflowValidationResult {
  checkedAt?: string;
}
