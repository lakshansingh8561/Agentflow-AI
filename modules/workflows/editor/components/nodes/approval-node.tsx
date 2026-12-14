"use client";

import { Handle, Position, type NodeProps } from "@xyflow/react";
import { ShieldCheck } from "lucide-react";

import type { WorkflowCanvasNode } from "@/modules/workflows/editor/types/editor.types";
import type { ApprovalNodeConfig } from "@/modules/workflows/nodes/approval/approval.types";

import { BaseWorkflowNode } from "./base-workflow-node";

export function ApprovalNode({
  data,
  selected,
}: NodeProps<WorkflowCanvasNode>) {
  const config = data.config as ApprovalNodeConfig;

  return (
    <BaseWorkflowNode
      title={data.label}
      badge="Approval"
      accentClass="bg-emerald-50 text-emerald-800 border-emerald-200"
      icon={<ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />}
      selected={selected}
      validationErrors={data.validationErrors}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="!h-3 !w-3 !border-2 !border-white !bg-slate-600"
      />
      <p className="truncate text-xs font-medium text-slate-700">
        {config.title}
      </p>
      <p className="line-clamp-2 text-xs text-slate-500">
        {config.description}
      </p>
      <Handle
        type="source"
        position={Position.Bottom}
        className="!h-3 !w-3 !border-2 !border-white !bg-emerald-600"
      />
    </BaseWorkflowNode>
  );
}
