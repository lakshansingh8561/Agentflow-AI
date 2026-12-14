"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";

import type { WorkflowValidationIssue } from "@/modules/workflows/definitions/workflow-validation";
import type {
  WorkflowCanvasNode,
  WorkflowCanvasNodeData,
  WorkflowMetadataState,
} from "@/modules/workflows/editor/types/editor.types";
import { AVAILABLE_BUSINESS_TOOLS } from "@/modules/workflows/editor/utils/node-templates";
import type { ActionNodeConfig } from "@/modules/workflows/nodes/action/action.types";
import type { AIAgentNodeConfig } from "@/modules/workflows/nodes/ai-agent/ai-agent.types";
import type { ApprovalNodeConfig } from "@/modules/workflows/nodes/approval/approval.types";
import type {
  ConditionNodeConfig,
  ConditionOperator,
  ConditionRule,
} from "@/modules/workflows/nodes/condition/condition.types";
import type { TriggerNodeConfig } from "@/modules/workflows/nodes/trigger/trigger.types";

interface NodeConfigPanelProps {
  selectedNode: WorkflowCanvasNode | null;
  metadata: WorkflowMetadataState;
  validationErrors: WorkflowValidationIssue[];
  onUpdateNodeData: (
    nodeId: string,
    updates: Partial<WorkflowCanvasNodeData>,
  ) => void;
  onDeleteNode: (nodeId: string) => void;
  onUpdateMetadata: (updates: Partial<WorkflowMetadataState>) => void;
}

const CONDITION_OPERATORS: Array<{ value: ConditionOperator; label: string }> = [
  { value: "equals", label: "Equals" },
  { value: "not_equals", label: "Not equals" },
  { value: "greater_than", label: "Greater than (>)" },
  { value: "greater_than_or_equal", label: "Greater or equal (>=)" },
  { value: "less_than", label: "Less than (<)" },
  { value: "less_than_or_equal", label: "Less or equal (<=)" },
  { value: "contains", label: "Contains" },
  { value: "not_contains", label: "Not contains" },
  { value: "exists", label: "Exists" },
  { value: "not_exists", label: "Not exists" },
  { value: "in", label: "In list" },
  { value: "not_in", label: "Not in list" },
];

function MappingEditor({
  title,
  mapping,
  onChange,
}: {
  title: string;
  mapping?: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
}) {
  const entries = Object.entries(mapping ?? {});
  const [newKey, setNewKey] = useState("");
  const [newVal, setNewVal] = useState("");

  function handleAdd() {
    const key = newKey.trim();
    if (!key) return;
    onChange({ ...(mapping ?? {}), [key]: newVal });
    setNewKey("");
    setNewVal("");
  }

  return (
    <div className="space-y-2 border-t pt-3">
      <p className="text-xs font-semibold text-slate-700">{title}</p>

      {entries.map(([key, value]) => (
        <div key={key} className="flex items-center gap-1.5">
          <input
            type="text"
            value={key}
            readOnly
            className="w-24 rounded border bg-slate-50 px-2 py-1 font-mono text-[11px] text-slate-700"
          />
          <input
            type="text"
            value={
              typeof value === "string" ? value : JSON.stringify(value ?? "")
            }
            onChange={(e) =>
              onChange({ ...(mapping ?? {}), [key]: e.target.value })
            }
            placeholder="{{trigger.field}}"
            className="min-w-0 flex-1 rounded border px-2 py-1 font-mono text-[11px]"
          />
          <button
            type="button"
            onClick={() => {
              const next = { ...(mapping ?? {}) };
              delete next[key];
              onChange(next);
            }}
            className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      ))}

      <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={newKey}
          onChange={(e) => setNewKey(e.target.value)}
          placeholder="key"
          className="w-24 rounded border px-2 py-1 font-mono text-[11px]"
        />
        <input
          type="text"
          value={newVal}
          onChange={(e) => setNewVal(e.target.value)}
          placeholder="{{trigger.value}}"
          className="min-w-0 flex-1 rounded border px-2 py-1 font-mono text-[11px]"
        />
        <button
          type="button"
          onClick={handleAdd}
          className="rounded border bg-slate-50 p-1 text-slate-600 hover:bg-slate-100"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

export function NodeConfigPanel({
  selectedNode,
  metadata,
  validationErrors,
  onUpdateNodeData,
  onDeleteNode,
  onUpdateMetadata,
}: NodeConfigPanelProps) {
  const [actionArgsError, setActionArgsError] = useState<string | null>(null);

  if (!selectedNode) {
    return (
      <aside className="flex w-80 shrink-0 flex-col border-l bg-white">
        <div className="border-b px-4 py-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Workflow Settings
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            Select a node on the canvas to configure it
          </p>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-700">
              Description
            </label>
            <textarea
              rows={3}
              value={metadata.description ?? ""}
              onChange={(e) =>
                onUpdateMetadata({ description: e.target.value })
              }
              placeholder="Describe what this workflow automates..."
              className="w-full rounded-md border px-2.5 py-1.5 text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-700">
              Failure Strategy
            </label>
            <select
              value={metadata.settings.failureStrategy ?? "stop"}
              onChange={(e) =>
                onUpdateMetadata({
                  settings: {
                    ...metadata.settings,
                    failureStrategy: e.target.value as "stop" | "continue",
                  },
                })
              }
              className="w-full rounded-md border px-2.5 py-1.5 text-xs"
            >
              <option value="stop">Stop on failure</option>
              <option value="continue">Continue on failure</option>
            </select>
          </div>

          {validationErrors.length > 0 && (
            <div className="space-y-1.5 rounded-lg border border-red-200 bg-red-50 p-3">
              <p className="text-xs font-semibold text-red-800">
                Validation Issues ({validationErrors.length})
              </p>
              <ul className="space-y-1 text-[11px] text-red-700">
                {validationErrors.map((err, idx) => (
                  <li key={`${err.code}-${idx}`}>• {err.message}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </aside>
    );
  }

  const nodeId = selectedNode.id;
  const nodeData = selectedNode.data;
  const nodeErrors = validationErrors.filter((e) => e.nodeId === nodeId);
  const nodeType = nodeData.nodeType;

  return (
    <aside className="flex w-80 shrink-0 flex-col border-l bg-white">
      <div className="flex items-center justify-between border-b px-4 py-3">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Configure {nodeType.replace("_", " ")}
          </h3>
          <p className="font-mono text-[10px] text-slate-400">
            {selectedNode.id}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onDeleteNode(selectedNode.id)}
          title="Delete node"
          className="rounded-md p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {nodeErrors.length > 0 && (
          <div className="space-y-1 rounded-lg border border-red-200 bg-red-50 p-2.5">
            {nodeErrors.map((err, idx) => (
              <p key={idx} className="text-[11px] text-red-700">
                • {err.message}
              </p>
            ))}
          </div>
        )}

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-slate-700">
            Node Name
          </label>
          <input
            type="text"
            value={selectedNode.data.label}
            onChange={(e) =>
              onUpdateNodeData(selectedNode.id, { label: e.target.value })
            }
            className="w-full rounded-md border px-2.5 py-1.5 text-xs"
          />
        </div>

        {nodeType === "trigger" && (() => {
          const cfg = selectedNode.data.config as TriggerNodeConfig;
          return (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700">
                  Trigger Type
                </label>
                <select
                  value={cfg.triggerType}
                  onChange={(e) => {
                    const nextType = e.target.value as TriggerNodeConfig["triggerType"];
                    const nextCfg: TriggerNodeConfig =
                      nextType === "event"
                        ? { triggerType: "event", eventName: cfg.eventName ?? "customer.created" }
                        : nextType === "webhook"
                          ? { triggerType: "webhook", webhookPath: cfg.webhookPath ?? "/webhooks/workflow" }
                          : { triggerType: "manual" };
                    onUpdateNodeData(selectedNode.id, { config: nextCfg });
                  }}
                  className="w-full rounded-md border px-2.5 py-1.5 text-xs"
                >
                  <option value="manual">Manual</option>
                  <option value="event">Event</option>
                  <option value="webhook">Webhook</option>
                </select>
              </div>

              {cfg.triggerType === "event" && (
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-700">
                    Event Name
                  </label>
                  <input
                    type="text"
                    value={cfg.eventName ?? ""}
                    onChange={(e) =>
                      onUpdateNodeData(selectedNode.id, {
                        config: { ...cfg, eventName: e.target.value },
                      })
                    }
                    placeholder="customer.created"
                    className="w-full rounded-md border px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>
              )}

              {cfg.triggerType === "webhook" && (
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-700">
                    Webhook Path
                  </label>
                  <input
                    type="text"
                    value={cfg.webhookPath ?? ""}
                    onChange={(e) =>
                      onUpdateNodeData(selectedNode.id, {
                        config: { ...cfg, webhookPath: e.target.value },
                      })
                    }
                    placeholder="/webhooks/lead"
                    className="w-full rounded-md border px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>
              )}
            </div>
          );
        })()}

        {nodeType === "ai_agent" && (() => {
          const cfg = selectedNode.data.config as AIAgentNodeConfig;
          return (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700">
                  Agent Instruction
                </label>
                <textarea
                  rows={5}
                  value={cfg.instruction}
                  onChange={(e) =>
                    onUpdateNodeData(selectedNode.id, {
                      config: { ...cfg, instruction: e.target.value },
                    })
                  }
                  placeholder="Describe the task for the AI Agent..."
                  className="w-full rounded-md border px-2.5 py-1.5 text-xs"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={cfg.streamResponse}
                  onChange={(e) =>
                    onUpdateNodeData(selectedNode.id, {
                      config: { ...cfg, streamResponse: e.target.checked },
                    })
                  }
                />
                Stream response
              </label>
            </div>
          );
        })()}

        {nodeType === "condition" && (() => {
          const cfg = selectedNode.data.config as ConditionNodeConfig;

          function updateRule(index: number, patch: Partial<ConditionRule>) {
            const nextRules = cfg.rules.map((r, i) =>
              i === index ? { ...r, ...patch } : r,
            );
            onUpdateNodeData(nodeId, {
              config: { ...cfg, rules: nextRules },
            });
          }

          return (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700">
                  Match Logic
                </label>
                <select
                  value={cfg.logic}
                  onChange={(e) =>
                    onUpdateNodeData(selectedNode.id, {
                      config: {
                        ...cfg,
                        logic: e.target.value as "and" | "or",
                      },
                    })
                  }
                  className="w-full rounded-md border px-2.5 py-1.5 text-xs"
                >
                  <option value="and">ALL rules match (AND)</option>
                  <option value="or">ANY rule matches (OR)</option>
                </select>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-700">
                    Rules
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                    onUpdateNodeData(nodeId, {
                      config: {
                        ...cfg,
                        rules: [
                          ...cfg.rules,
                          {
                            id: `rule-${Date.now().toString(36)}`,
                            field: "status",
                            operator: "equals",
                            value: "active",
                          },
                        ],
                      },
                    })
                  }
                    className="inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium hover:bg-slate-50"
                  >
                    <Plus className="h-3 w-3" /> Add Rule
                  </button>
                </div>

                {cfg.rules.map((rule, idx) => (
                  <div
                    key={rule.id}
                    className="space-y-1.5 rounded-lg border bg-slate-50 p-2"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <input
                        type="text"
                        value={rule.field}
                        onChange={(e) =>
                          updateRule(idx, { field: e.target.value })
                        }
                        placeholder="field.path"
                        className="min-w-0 flex-1 rounded border bg-white px-2 py-1 font-mono text-[11px]"
                      />
                      {cfg.rules.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateNodeData(selectedNode.id, {
                              config: {
                                ...cfg,
                                rules: cfg.rules.filter((_, i) => i !== idx),
                              },
                            })
                          }
                          className="rounded p-1 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>

                    <select
                      value={rule.operator}
                      onChange={(e) =>
                        updateRule(idx, {
                          operator: e.target.value as ConditionOperator,
                        })
                      }
                      className="w-full rounded border bg-white px-2 py-1 text-[11px]"
                    >
                      {CONDITION_OPERATORS.map((op) => (
                        <option key={op.value} value={op.value}>
                          {op.label}
                        </option>
                      ))}
                    </select>

                    {!["exists", "not_exists"].includes(rule.operator) && (
                      <input
                        type="text"
                        value={
                          rule.value === undefined ? "" : String(rule.value)
                        }
                        onChange={(e) => {
                          const raw = e.target.value;
                          const num = Number(raw);
                          const parsed =
                            raw.trim() !== "" && !Number.isNaN(num)
                              ? num
                              : raw === "true"
                                ? true
                                : raw === "false"
                                  ? false
                                  : raw;
                          updateRule(idx, { value: parsed });
                        }}
                        placeholder="Comparison value"
                        className="w-full rounded border bg-white px-2 py-1 text-[11px]"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          );
        })()}

        {nodeType === "action" && (() => {
          const cfg = selectedNode.data.config as ActionNodeConfig;
          return (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700">
                  Business Tool
                </label>
                <select
                  value={cfg.toolName}
                  onChange={(e) => {
                    const selectedTool = AVAILABLE_BUSINESS_TOOLS.find(
                      (t) => t.name === e.target.value,
                    );
                    onUpdateNodeData(selectedNode.id, {
                      config: {
                        ...cfg,
                        toolName: e.target.value,
                        arguments:
                          selectedTool?.sampleArguments ?? cfg.arguments,
                      },
                    });
                  }}
                  className="w-full rounded-md border px-2.5 py-1.5 text-xs"
                >
                  {AVAILABLE_BUSINESS_TOOLS.map((tool) => (
                    <option key={tool.name} value={tool.name}>
                      {tool.label} ({tool.name})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700">
                  Arguments (JSON)
                </label>
                <textarea
                  rows={5}
                  defaultValue={JSON.stringify(cfg.arguments ?? {}, null, 2)}
                  key={`${selectedNode.id}-${cfg.toolName}`}
                  onChange={(e) => {
                    try {
                      const parsed = JSON.parse(e.target.value) as Record<
                        string,
                        unknown
                      >;
                      setActionArgsError(null);
                      onUpdateNodeData(selectedNode.id, {
                        config: { ...cfg, arguments: parsed },
                      });
                    } catch {
                      setActionArgsError("Invalid JSON object.");
                    }
                  }}
                  className="w-full rounded-md border px-2.5 py-1.5 font-mono text-[11px]"
                />
                {actionArgsError && (
                  <p className="text-[11px] text-red-600">{actionArgsError}</p>
                )}
              </div>
            </div>
          );
        })()}

        {nodeType === "approval" && (() => {
          const cfg = selectedNode.data.config as ApprovalNodeConfig;
          return (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700">
                  Approval Title
                </label>
                <input
                  type="text"
                  value={cfg.title}
                  onChange={(e) =>
                    onUpdateNodeData(selectedNode.id, {
                      config: { ...cfg, title: e.target.value },
                    })
                  }
                  className="w-full rounded-md border px-2.5 py-1.5 text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700">
                  Description
                </label>
                <textarea
                  rows={4}
                  value={cfg.description}
                  onChange={(e) =>
                    onUpdateNodeData(selectedNode.id, {
                      config: { ...cfg, description: e.target.value },
                    })
                  }
                  className="w-full rounded-md border px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>
          );
        })()}

        <MappingEditor
          title="Input Mapping"
          mapping={selectedNode.data.inputMapping}
          onChange={(next) =>
            onUpdateNodeData(selectedNode.id, { inputMapping: next })
          }
        />

        <MappingEditor
          title="Output Mapping"
          mapping={selectedNode.data.outputMapping}
          onChange={(next) =>
            onUpdateNodeData(selectedNode.id, { outputMapping: next })
          }
        />
      </div>
    </aside>
  );
}
