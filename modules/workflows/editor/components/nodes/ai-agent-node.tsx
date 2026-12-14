"use client";

import { Handle, Position, type NodeProps } from "@xyflow/react";
import { Bot } from "lucide-react";

import type { WorkflowCanvasNode } from "@/modules/workflows/editor/types/editor.types";
import type { AIAgentNodeConfig } from "@/modules/workflows/nodes/ai-agent/ai-agent.types";

import { BaseWorkflowNode } from "./base-workflow-node";

export function AIAgentNode({ data, selected }: NodeProps<WorkflowCanvasNode>) {
  const config = data.config as AIAgentNodeConfig;

  return (
    <BaseWorkflowNode
      title={data.label}
      badge="AI Agent"
      accentClass="bg-indigo-50 text-indigo-800 border-indigo-200"
      icon={<Bot className="h-3.5 w-3.5 text-indigo-600" />}
      selected={selected}
      validationErrors={data.validationErrors}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="!h-3 !w-3 !border-2 !border-white !bg-slate-600"
      />
      <p className="line-clamp-2 text-xs text-slate-500">
        {config.instruction || "No instruction configured"}
      </p>
      <Handle
        type="source"
        position={Position.Bottom}
        className="!h-3 !w-3 !border-2 !border-white !bg-indigo-600"
      />
    </BaseWorkflowNode>
  );
}
