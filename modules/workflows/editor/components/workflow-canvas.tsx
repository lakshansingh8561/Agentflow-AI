"use client";

import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  useReactFlow,
  type Connection,
  type Edge,
  type NodeTypes,
  type OnEdgesChange,
  type OnNodesChange,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useCallback, useMemo, type DragEvent } from "react";

import type { WorkflowNodeType } from "@/modules/workflows/definitions/workflow.types";
import type {
  WorkflowCanvasEdge,
  WorkflowCanvasNode,
} from "@/modules/workflows/editor/types/editor.types";

import { ActionNode } from "./nodes/action-node";
import { AIAgentNode } from "./nodes/ai-agent-node";
import { ApprovalNode } from "./nodes/approval-node";
import { ConditionNode } from "./nodes/condition-node";
import { TriggerNode } from "./nodes/trigger-node";

interface WorkflowCanvasProps {
  nodes: WorkflowCanvasNode[];
  edges: WorkflowCanvasEdge[];
  onNodesChange: OnNodesChange<WorkflowCanvasNode>;
  onEdgesChange: OnEdgesChange<WorkflowCanvasEdge>;
  onConnect: (connection: Connection) => void;
  isValidConnection: (connection: Edge | Connection) => boolean;
  onSelectNode: (nodeId: string | null) => void;
  onDropNewNode: (
    nodeType: WorkflowNodeType,
    position: { x: number; y: number },
  ) => void;
}

export function WorkflowCanvas({
  nodes,
  edges,
  onNodesChange,
  onEdgesChange,
  onConnect,
  isValidConnection,
  onSelectNode,
  onDropNewNode,
}: WorkflowCanvasProps) {
  const { screenToFlowPosition } = useReactFlow();

  const nodeTypes: NodeTypes = useMemo(
    () => ({
      trigger: TriggerNode,
      ai_agent: AIAgentNode,
      condition: ConditionNode,
      action: ActionNode,
      approval: ApprovalNode,
    }),
    [],
  );

  const onDragOver = useCallback((event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  }, []);

  const onDrop = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      const nodeType = event.dataTransfer.getData(
        "application/agentflow-node",
      ) as WorkflowNodeType | "";

      if (!nodeType) {
        return;
      }

      const position = screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });

      onDropNewNode(nodeType, position);
    },
    [onDropNewNode, screenToFlowPosition],
  );

  return (
    <div className="relative h-full w-full flex-1 bg-slate-50">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        isValidConnection={isValidConnection}
        onNodeClick={(_event, node) => onSelectNode(node.id)}
        onPaneClick={() => onSelectNode(null)}
        onDragOver={onDragOver}
        onDrop={onDrop}
        connectionLineStyle={{ stroke: "#6366f1", strokeWidth: 2 }}
        fitView
        deleteKeyCode={["Backspace", "Delete"]}
        proOptions={{ hideAttribution: true }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={18}
          size={1}
          color="#cbd5e1"
          bgColor="#f8fafc"
        />
        <Controls />
        <MiniMap
          pannable
          zoomable
          nodeStrokeWidth={3}
          className="!rounded-lg !border !border-slate-200 !bg-white/95"
        />
      </ReactFlow>
    </div>
  );
}
