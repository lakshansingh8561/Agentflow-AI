"use client";

import { Bot, Cog, GitBranch, Plus, ShieldCheck, Zap } from "lucide-react";
import type { DragEvent, ReactNode } from "react";

import type { WorkflowNodeType } from "@/modules/workflows/definitions/workflow.types";
import { NODE_TEMPLATES } from "@/modules/workflows/editor/utils/node-templates";

interface NodeLibraryProps {
  onAddNode: (nodeType: WorkflowNodeType) => void;
}

const NODE_ICONS: Record<WorkflowNodeType, ReactNode> = {
  trigger: <Zap className="h-4 w-4 text-amber-600" />,
  ai_agent: <Bot className="h-4 w-4 text-indigo-600" />,
  condition: <GitBranch className="h-4 w-4 text-violet-600" />,
  action: <Cog className="h-4 w-4 text-sky-600" />,
  approval: <ShieldCheck className="h-4 w-4 text-emerald-600" />,
};

export function NodeLibrary({ onAddNode }: NodeLibraryProps) {
  function handleDragStart(
    event: DragEvent<HTMLDivElement>,
    nodeType: WorkflowNodeType,
  ) {
    event.dataTransfer.setData("application/agentflow-node", nodeType);
    event.dataTransfer.effectAllowed = "move";
  }

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r bg-white">
      <div className="border-b px-4 py-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Node Library
        </h3>
        <p className="mt-0.5 text-xs text-slate-400">
          Drag onto canvas or click + to add
        </p>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {NODE_TEMPLATES.map((template) => (
          <div
            key={template.type}
            draggable
            onDragStart={(e) => handleDragStart(e, template.type)}
            className="group flex cursor-grab items-start gap-3 rounded-lg border border-slate-200 bg-slate-50/60 p-2.5 transition hover:border-slate-300 hover:bg-white active:cursor-grabbing"
          >
            <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border bg-white shadow-2xs">
              {NODE_ICONS[template.type]}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-semibold text-slate-800">
                  {template.label}
                </span>
                <button
                  type="button"
                  onClick={() => onAddNode(template.type)}
                  title={`Add ${template.label} node`}
                  className="rounded p-0.5 text-slate-400 transition hover:bg-slate-200 hover:text-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-slate-500">
                {template.description}
              </p>
            </div>
          </div>
        ))}
      </div>
    </aside>
  );
}
