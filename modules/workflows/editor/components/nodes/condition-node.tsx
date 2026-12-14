"use client";

import { Handle, Position, type NodeProps } from "@xyflow/react";
import { GitBranch } from "lucide-react";

import type { WorkflowCanvasNode } from "@/modules/workflows/editor/types/editor.types";
import type { ConditionNodeConfig } from "@/modules/workflows/nodes/condition/condition.types";

import { BaseWorkflowNode } from "./base-workflow-node";

export function ConditionNode({
  data,
  selected,
}: NodeProps<WorkflowCanvasNode>) {
  const config = data.config as ConditionNodeConfig;

  return (
    <BaseWorkflowNode
      title={data.label}
      badge="Condition"
      accentClass="bg-violet-50 text-violet-800 border-violet-200"
      icon={<GitBranch className="h-3.5 w-3.5 text-violet-600" />}
      selected={selected}
      validationErrors={data.validationErrors}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="!h-3 !w-3 !border-2 !border-white !bg-slate-600"
      />
      <p className="text-xs text-slate-500">
        {config.rules.length} rule{config.rules.length === 1 ? "" : "s"} (
        <span className="font-semibold uppercase">{config.logic}</span>)
      </p>

      <div className="mt-2 flex items-center justify-between pt-1 text-[11px] font-semibold">
        <span className="text-emerald-700">True</span>
        <span className="text-red-700">False</span>
      </div>

      <Handle
        id="true"
        type="source"
        position={Position.Bottom}
        style={{ left: "28%" }}
        className="!h-3 !w-3 !border-2 !border-white !bg-emerald-600"
      />
      <Handle
        id="false"
        type="source"
        position={Position.Bottom}
        style={{ left: "72%" }}
        className="!h-3 !w-3 !border-2 !border-white !bg-red-600"
      />
    </BaseWorkflowNode>
  );
}
