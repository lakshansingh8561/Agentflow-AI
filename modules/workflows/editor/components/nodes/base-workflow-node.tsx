"use client";

import { AlertCircle } from "lucide-react";
import type { ReactNode } from "react";

import type { WorkflowValidationIssue } from "@/modules/workflows/definitions/workflow-validation";

interface BaseWorkflowNodeProps {
  title: string;
  badge: string;
  accentClass: string;
  icon: ReactNode;
  selected?: boolean;
  validationErrors?: WorkflowValidationIssue[];
  children?: ReactNode;
}

export function BaseWorkflowNode({
  title,
  badge,
  accentClass,
  icon,
  selected,
  validationErrors,
  children,
}: BaseWorkflowNodeProps) {
  const hasErrors = Boolean(validationErrors && validationErrors.length > 0);

  return (
    <div
      className={`min-w-[230px] max-w-[260px] rounded-xl border bg-white shadow-sm transition ${
        selected
          ? "border-slate-900 ring-2 ring-slate-900/15"
          : hasErrors
            ? "border-red-400 ring-2 ring-red-500/15"
            : "border-slate-200 hover:border-slate-300"
      }`}
    >
      <div
        className={`flex items-center justify-between gap-2 rounded-t-xl border-b px-3 py-2 ${accentClass}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="shrink-0">{icon}</span>
          <span className="truncate text-xs font-semibold uppercase tracking-wide">
            {badge}
          </span>
        </div>

        {hasErrors && (
          <span
            title={validationErrors?.[0]?.message}
            className="flex shrink-0 items-center gap-1 rounded-full bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-700"
          >
            <AlertCircle className="h-3 w-3" />
            {validationErrors?.length}
          </span>
        )}
      </div>

      <div className="space-y-1.5 px-3 py-2.5">
        <p className="truncate text-sm font-semibold text-slate-900">{title}</p>
        {children}
      </div>
    </div>
  );
}
