"use client";

import { Handle, Position, type NodeProps } from "@xyflow/react";
import { Cog } from "lucide-react";

import type { WorkflowCanvasNode } from "@/modules/workflows/editor/types/editor.types";
import type { ActionNodeConfig } from "@/modules/workflows/nodes/action/action.types";

import { BaseWorkflowNode } from "./base-workflow-node";

export function ActionNode({ data, selected }: NodeProps<WorkflowCanvasNode>) {
  const config = data.config as ActionNodeConfig;

  return (
    <BaseWorkflowNode
      title={data.label}
      badge="Action"
      accentClass="bg-sky-50 text-sky-800 border-sky-200"
      icon={<Cog className="h-3.5 w-3.5 text-sky-600" />}
      selected={selected}
      validationErrors={data.validationErrors}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="!h-3 !w-3 !border-2 !border-white !bg-slate-600"
      />
      <p className="truncate text-xs text-slate-500">
        Tool: <span className="font-mono text-slate-700">{config.toolName}</span>
      </p>
      <Handle
        type="source"
        position={Position.Bottom}
        className="!h-3 !w-3 !border-2 !border-white !bg-sky-600"
      />
    </BaseWorkflowNode>
  );
}
