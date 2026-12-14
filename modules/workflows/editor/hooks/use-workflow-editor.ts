"use client";

import {
  addEdge,
  type Connection,
  type Edge,
  type OnEdgesChange,
  type OnNodesChange,
} from "@xyflow/react";
import { useCallback, useMemo, useState } from "react";
import { toast } from "sonner";

import { validateWorkflowDefinition } from "@/modules/workflows/definitions/workflow-validation";
import type {
  WorkflowDefinition,
  WorkflowNodeType,
} from "@/modules/workflows/definitions/workflow.types";
import type { DryRunWorkflowResult } from "@/modules/workflows/engine/workflow-dry-run.service";

import {
  toReactFlowGraph,
  toWorkflowDefinition,
} from "../adapters/workflow-editor.adapter";
import type {
  EditorValidationState,
  WorkflowCanvasEdge,
  WorkflowCanvasNode,
  WorkflowCanvasNodeData,
  WorkflowMetadataState,
} from "../types/editor.types";
import { getNodeTemplate } from "../utils/node-templates";

function decorateEdge(connection: Connection): WorkflowCanvasEdge {
  const id = `edge-${connection.source}-${connection.sourceHandle ?? "out"}-${connection.target}-${Date.now()}`;
  if (connection.sourceHandle === "true") {
    return {
      ...connection,
      id,
      label: "True",
      style: { stroke: "#16a34a", strokeWidth: 2 },
      labelStyle: { fill: "#15803d", fontWeight: 600, fontSize: 11 },
    };
  }
  if (connection.sourceHandle === "false") {
    return {
      ...connection,
      id,
      label: "False",
      style: { stroke: "#dc2626", strokeWidth: 2 },
      labelStyle: { fill: "#b91c1c", fontWeight: 600, fontSize: 11 },
    };
  }
  return {
    ...connection,
    id,
    style: { stroke: "#64748b", strokeWidth: 2 },
  };
}

export function useWorkflowEditor(initialWorkflow: WorkflowDefinition) {
  const initialGraph = useMemo(
    () => toReactFlowGraph(initialWorkflow),
    [initialWorkflow],
  );

  const [metadata, setMetadata] = useState<WorkflowMetadataState>(
    initialGraph.metadata,
  );
  const [nodes, setNodes] = useState<WorkflowCanvasNode[]>(initialGraph.nodes);
  const [edges, setEdges] = useState<WorkflowCanvasEdge[]>(initialGraph.edges);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(
    initialGraph.nodes[0]?.id ?? null,
  );
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);
  const validation = useMemo<EditorValidationState>(() => {
    const def = toWorkflowDefinition({ metadata, nodes, edges });
    return validateWorkflowDefinition(def);
  }, [metadata, nodes, edges]);

  const nodesWithValidation = useMemo<WorkflowCanvasNode[]>(() => {
    return nodes.map((node) => ({
      ...node,
      data: {
        ...node.data,
        validationErrors: validation.errors.filter((e) => e.nodeId === node.id),
      },
    }));
  }, [nodes, validation.errors]);

  const buildWorkflowDefinition = useCallback(
    (overrideMetadata?: Partial<WorkflowMetadataState>): WorkflowDefinition =>
      toWorkflowDefinition({
        metadata: { ...metadata, ...overrideMetadata },
        nodes,
        edges,
      }),
    [metadata, nodes, edges],
  );

  const validate = useCallback((): EditorValidationState => {
    const def = buildWorkflowDefinition();
    return {
      ...validateWorkflowDefinition(def),
      checkedAt: new Date().toISOString(),
    };
  }, [buildWorkflowDefinition]);

  const onNodesChange: OnNodesChange<WorkflowCanvasNode> = useCallback(
    (changes) => {
      setNodes((nds) => changes.applyTo(nds));
      if (changes.toArray().some((c) => c.type !== "select")) {
        setIsDirty(true);
      }
    },
    [],
  );

  const onEdgesChange: OnEdgesChange<WorkflowCanvasEdge> = useCallback(
    (changes) => {
      setEdges((eds) => changes.applyTo(eds));
      if (changes.toArray().some((c) => c.type !== "select")) {
        setIsDirty(true);
      }
    },
    [],
  );

  const isValidConnection = useCallback(
    (connection: Edge | Connection) => {
      if (!connection.source || !connection.target) {
        return false;
      }
      if (connection.source === connection.target) {
        return false;
      }

      const targetNode = nodes.find((n) => n.id === connection.target);
      if (targetNode?.data.nodeType === "trigger") {
        return false;
      }

      const sourceNode = nodes.find((n) => n.id === connection.source);
      if (!sourceNode) {
        return false;
      }

      const existingFromSource = edges.filter(
        (e) => e.source === connection.source,
      );

      if (sourceNode.data.nodeType === "condition") {
        if (
          connection.sourceHandle !== "true" &&
          connection.sourceHandle !== "false"
        ) {
          return false;
        }
        return !existingFromSource.some(
          (e) => e.sourceHandle === connection.sourceHandle,
        );
      }

      return existingFromSource.length === 0;
    },
    [edges, nodes],
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      if (!isValidConnection(connection)) {
        toast.error("Invalid workflow connection.");
        return;
      }
      setEdges((eds) => addEdge(decorateEdge(connection), eds));
      setIsDirty(true);
    },
    [isValidConnection],
  );

  const addNodeAtPosition = useCallback(
    (nodeType: WorkflowNodeType, position: { x: number; y: number }) => {
      if (
        nodeType === "trigger" &&
        nodes.some((n) => n.data.nodeType === "trigger")
      ) {
        toast.error("A workflow can only have one Trigger node.");
        return null;
      }

      const template = getNodeTemplate(nodeType);
      const id = `${nodeType}-${Date.now().toString(36)}`;

      const newNode: WorkflowCanvasNode = {
        id,
        type: nodeType,
        position,
        data: {
          label: template.defaultName,
          nodeType,
          config: template.defaultConfig(),
        },
      };

      setNodes((prev) => [...prev, newNode]);
      setSelectedNodeId(id);
      setIsDirty(true);
      return id;
    },
    [nodes],
  );

  const updateNodeData = useCallback(
    (nodeId: string, updates: Partial<WorkflowCanvasNodeData>) => {
      setNodes((prev) =>
        prev.map((node) =>
          node.id === nodeId
            ? { ...node, data: { ...node.data, ...updates } }
            : node,
        ),
      );
      setIsDirty(true);
    },
    [],
  );

  const deleteNode = useCallback(
    (nodeId: string) => {
      setNodes((prev) => prev.filter((n) => n.id !== nodeId));
      setEdges((prev) =>
        prev.filter((e) => e.source !== nodeId && e.target !== nodeId),
      );
      setSelectedNodeId((prev) => (prev === nodeId ? null : prev));
      setIsDirty(true);
    },
    [],
  );

  const updateMetadata = useCallback(
    (updates: Partial<WorkflowMetadataState>) => {
      setMetadata((prev) => ({ ...prev, ...updates }));
      setIsDirty(true);
    },
    [],
  );

  const saveWorkflow = useCallback(
    async (overrideMetadata?: Partial<WorkflowMetadataState>) => {
      const candidate = buildWorkflowDefinition(overrideMetadata);
      const check = validateWorkflowDefinition(candidate);

      if (!check.valid) {
        toast.error(
          check.errors[0]?.message ?? "Please fix validation errors before saving.",
        );
        return false;
      }

      setIsSaving(true);
      try {
        const res = await fetch(`/api/workflows/${candidate.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ workflow: candidate }),
        });
        const data = (await res.json()) as {
          success: boolean;
          workflow?: WorkflowDefinition;
          error?: string;
        };

        if (!res.ok || !data.success) {
          toast.error(data.error ?? "Failed to save workflow.");
          return false;
        }

        if (overrideMetadata) {
          setMetadata((prev) => ({ ...prev, ...overrideMetadata }));
        }
        setIsDirty(false);
        toast.success("Workflow saved.");
        return true;
      } catch {
        toast.error("Network error while saving workflow.");
        return false;
      } finally {
        setIsSaving(false);
      }
    },
    [buildWorkflowDefinition],
  );

  const runDryTest = useCallback(
    async (triggerInput: Record<string, unknown>): Promise<DryRunWorkflowResult | null> => {
      const candidate = buildWorkflowDefinition();

      setIsTesting(true);
      try {
        const res = await fetch(`/api/workflows/${candidate.id}/test`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ workflow: candidate, triggerInput }),
        });
        const data = (await res.json()) as DryRunWorkflowResult & {
          success?: boolean;
          error?: string;
        };
        return data;
      } catch {
        toast.error("Failed to run dry-run test.");
        return null;
      } finally {
        setIsTesting(false);
      }
    },
    [buildWorkflowDefinition],
  );

  const executeWorkflow = useCallback(
    async (params: {
      conversationId: string;
      triggerInput?: Record<string, unknown>;
    }): Promise<{ executionId: string; status: string } | null> => {
      if (isDirty) {
        const saved = await saveWorkflow();
        if (!saved) {
          return null;
        }
      }

      setIsExecuting(true);
      try {
        const res = await fetch(`/api/workflows/${metadata.id}/execute`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            conversationId: params.conversationId,
            triggerInput: params.triggerInput ?? {},
          }),
        });
        const data = (await res.json()) as {
          success: boolean;
          executionId?: string;
          status?: string;
          error?: string;
        };

        if (!res.ok || !data.success || !data.executionId) {
          toast.error(data.error ?? "Failed to execute workflow.");
          return null;
        }

        toast.success("Workflow execution queued.");
        return {
          executionId: data.executionId,
          status: data.status ?? "pending",
        };
      } catch {
        toast.error("Network error while starting execution.");
        return null;
      } finally {
        setIsExecuting(false);
      }
    },
    [isDirty, metadata.id, saveWorkflow],
  );

  const selectedNode = useMemo(
    () => nodesWithValidation.find((n) => n.id === selectedNodeId) ?? null,
    [nodesWithValidation, selectedNodeId],
  );

  return {
    metadata,
    nodes: nodesWithValidation,
    edges,
    selectedNodeId,
    selectedNode,
    isDirty,
    isSaving,
    isTesting,
    isExecuting,
    validation,
    setSelectedNodeId,
    onNodesChange,
    onEdgesChange,
    onConnect,
    isValidConnection,
    addNodeAtPosition,
    updateNodeData,
    deleteNode,
    updateMetadata,
    validate,
    saveWorkflow,
    runDryTest,
    executeWorkflow,
  };
}
