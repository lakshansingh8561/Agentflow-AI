"use client";

import { Handle, Position, type NodeProps } from "@xyflow/react";
import { Zap } from "lucide-react";

import type { WorkflowCanvasNode } from "@/modules/workflows/editor/types/editor.types";
import type { TriggerNodeConfig } from "@/modules/workflows/nodes/trigger/trigger.types";

import { BaseWorkflowNode } from "./base-workflow-node";

export function TriggerNode({ data, selected }: NodeProps<WorkflowCanvasNode>) {
  const config = data.config as TriggerNodeConfig;

  return (
    <BaseWorkflowNode
      title={data.label}
      badge="Trigger"
      accentClass="bg-amber-50 text-amber-800 border-amber-200"
      icon={<Zap className="h-3.5 w-3.5 text-amber-600" />}
      selected={selected}
      validationErrors={data.validationErrors}
    >
      <p className="text-xs text-slate-500">
        Mode: <span className="font-medium text-slate-700">{config.triggerType}</span>
      </p>
      {config.triggerType === "event" && config.eventName && (
        <p className="truncate text-xs text-slate-500">
          Event: <span className="font-mono">{config.eventName}</span>
        </p>
      )}
      {config.triggerType === "webhook" && config.webhookPath && (
        <p className="truncate text-xs text-slate-500">
          Path: <span className="font-mono">{config.webhookPath}</span>
        </p>
      )}
      <Handle
        type="source"
        position={Position.Bottom}
        className="!h-3 !w-3 !border-2 !border-white !bg-amber-600"
      />
    </BaseWorkflowNode>
  );
}
