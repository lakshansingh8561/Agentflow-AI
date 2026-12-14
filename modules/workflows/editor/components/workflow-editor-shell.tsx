"use client";

import { ReactFlowProvider } from "@xyflow/react";
import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import type { WorkflowDefinition } from "@/modules/workflows/definitions/workflow.types";
import type { DryRunWorkflowResult } from "@/modules/workflows/engine/workflow-dry-run.service";
import { useWorkflowEditor } from "@/modules/workflows/editor/hooks/use-workflow-editor";

import { NodeConfigPanel } from "./node-config-panel";
import { NodeLibrary } from "./node-library";
import { WorkflowCanvas } from "./workflow-canvas";
import { WorkflowToolbar } from "./workflow-toolbar";

interface WorkflowEditorShellProps {
  initialWorkflow: WorkflowDefinition;
}

interface ConversationOption {
  id: string;
  title: string;
}

interface NodeExecutionSummary {
  node_id: string;
  node_type: string;
  status: string;
  output?: unknown;
  error?: unknown;
}

interface ExecutionDetails {
  status: string;
  nodeExecutions: NodeExecutionSummary[];
  completedAt?: string | null;
  pendingApproval?: {
    approvalId: string;
    nodeId: string;
    source: string;
  } | null;
}

const TERMINAL_EXECUTION_STATUSES = new Set([
  "completed",
  "failed",
  "cancelled",
  "awaiting_approval",
  "waiting_for_clarification",
]);

export function WorkflowEditorShell({
  initialWorkflow,
}: WorkflowEditorShellProps) {
  const editor = useWorkflowEditor(initialWorkflow);

  const [testModalOpen, setTestModalOpen] = useState(false);
  const [sampleInputText, setSampleInputText] = useState(
    '{\n  "amount": 250,\n  "customerName": "Ada Lovelace"\n}',
  );
  const [dryRunResult, setDryRunResult] =
    useState<DryRunWorkflowResult | null>(null);

  const [executeModalOpen, setExecuteModalOpen] = useState(false);
  const [conversations, setConversations] = useState<ConversationOption[]>([]);
  const [selectedConversationId, setSelectedConversationId] = useState("");
  const [executeInputText, setExecuteInputText] = useState("{}");
  const [lastExecution, setLastExecution] = useState<{
    executionId: string;
    status: string;
  } | null>(null);
  const [executionDetails, setExecutionDetails] =
    useState<ExecutionDetails | null>(null);
  const [isResuming, setIsResuming] = useState(false);
  const [pollNonce, setPollNonce] = useState(0);

  useEffect(() => {
    if (!executeModalOpen) return;

    fetch("/api/conversations")
      .then((res) => res.json())
      .then((resBody: { data?: ConversationOption[]; conversations?: ConversationOption[] }) => {
        const list = resBody.data ?? resBody.conversations ?? [];
        setConversations(list);
        if (list.length > 0 && !selectedConversationId) {
          setSelectedConversationId(list[0].id);
        }
      })
      .catch(() => {
        // User can still create a new conversation automatically.
      });
  }, [executeModalOpen, selectedConversationId]);

  useEffect(() => {
    if (!executeModalOpen || !lastExecution?.executionId) {
      return;
    }

    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;

    async function pollExecutionStatus() {
      try {
        const res = await fetch(
          `/api/workflows/executions/${lastExecution!.executionId}`,
        );
        if (!res.ok) return;
        const body = (await res.json()) as {
          success?: boolean;
          execution?: {
            status: string;
            completedAt?: string | null;
            state?: {
              pendingApproval?: {
                approvalId: string;
                nodeId: string;
                source: string;
              } | null;
            };
          };
          nodeExecutions?: NodeExecutionSummary[];
        };

        if (cancelled || !body.success || !body.execution) return;

        const nextStatus = body.execution.status;
        setExecutionDetails({
          status: nextStatus,
          nodeExecutions: body.nodeExecutions ?? [],
          completedAt: body.execution.completedAt ?? null,
          pendingApproval: body.execution.state?.pendingApproval ?? null,
        });
        setLastExecution((prev) =>
          prev ? { ...prev, status: nextStatus } : prev,
        );

        if (!TERMINAL_EXECUTION_STATUSES.has(nextStatus)) {
          timerId = setTimeout(() => {
            void pollExecutionStatus();
          }, 1500);
        }
      } catch {
        if (!cancelled) {
          timerId = setTimeout(() => {
            void pollExecutionStatus();
          }, 2500);
        }
      }
    }

    void pollExecutionStatus();

    return () => {
      cancelled = true;
      if (timerId) {
        clearTimeout(timerId);
      }
    };
  }, [executeModalOpen, lastExecution?.executionId, pollNonce]);

  async function handleApproveAndResume() {
    if (
      !lastExecution?.executionId ||
      !executionDetails?.pendingApproval?.approvalId
    ) {
      return;
    }

    setIsResuming(true);
    try {
      const res = await fetch(
        `/api/workflows/executions/${lastExecution.executionId}/resume`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            approvalId: executionDetails.pendingApproval.approvalId,
          }),
        },
      );
      const data = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !data.success) {
        toast.error(data.error ?? "Failed to resume workflow execution.");
        return;
      }

      toast.success("Approval granted. Resuming workflow...");
      setLastExecution((prev) =>
        prev ? { ...prev, status: "running" } : prev,
      );
      setPollNonce((n) => n + 1);
    } catch {
      toast.error("Network error while resuming execution.");
    } finally {
      setIsResuming(false);
    }
  }

  async function handleRunTest() {
    let parsedInput: Record<string, unknown> = {};
    try {
      parsedInput = JSON.parse(sampleInputText) as Record<string, unknown>;
    } catch {
      toast.error("Sample trigger input must be valid JSON.");
      return;
    }

    const res = await editor.runDryTest(parsedInput);
    if (res) {
      setDryRunResult(res);
    }
  }

  async function handleRunExecution() {
    let parsedInput: Record<string, unknown> = {};
    try {
      parsedInput = JSON.parse(executeInputText) as Record<string, unknown>;
    } catch {
      toast.error("Trigger input must be valid JSON.");
      return;
    }

    if (editor.metadata.status !== "published") {
      const saved = await editor.saveWorkflow({ status: "published" });
      if (!saved) return;
    }

    let conversationId = selectedConversationId;
    if (!conversationId) {
      const convRes = await fetch("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `Workflow: ${editor.metadata.name}`,
        }),
      });
      const convData = (await convRes.json()) as {
        data?: { id: string };
        conversation?: { id: string };
        error?: string;
      };
      const createdId = convData.data?.id ?? convData.conversation?.id;
      if (!convRes.ok || !createdId) {
        toast.error(
          convData.error ?? "Failed to create conversation for workflow execution.",
        );
        return;
      }
      conversationId = createdId;
      setSelectedConversationId(conversationId);
    }

    const normalizedTriggerInput =
      "payload" in parsedInput &&
      "triggeredAt" in parsedInput &&
      "source" in parsedInput
        ? parsedInput
        : {
            payload: parsedInput,
            triggeredAt: new Date().toISOString(),
            source: "manual",
          };

    setExecutionDetails(null);
    const result = await editor.executeWorkflow({
      conversationId,
      triggerInput: normalizedTriggerInput,
    });
    if (result) {
      setLastExecution(result);
    }
  }

  return (
    <div className="flex h-[calc(100vh-4rem)] flex-col overflow-hidden bg-slate-50">
      <WorkflowToolbar
        metadata={editor.metadata}
        isDirty={editor.isDirty}
        isSaving={editor.isSaving}
        isTesting={editor.isTesting}
        isExecuting={editor.isExecuting}
        validation={editor.validation}
        onUpdateMetadata={editor.updateMetadata}
        onValidate={() => {
          const result = editor.validate();
          if (result.valid) {
            toast.success("Workflow is valid.");
          } else {
            toast.error(
              `${result.errors.length} validation error(s) found.`,
            );
          }
        }}
        onSave={() => void editor.saveWorkflow()}
        onOpenTest={() => {
          setDryRunResult(null);
          setTestModalOpen(true);
        }}
        onOpenExecute={() => {
          setLastExecution(null);
          setExecuteModalOpen(true);
        }}
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <NodeLibrary
          onAddNode={(nodeType) =>
            editor.addNodeAtPosition(nodeType, {
              x: 240 + editor.nodes.length * 24,
              y: 120 + editor.nodes.length * 40,
            })
          }
        />

        <ReactFlowProvider>
          <WorkflowCanvas
            nodes={editor.nodes}
            edges={editor.edges}
            onNodesChange={editor.onNodesChange}
            onEdgesChange={editor.onEdgesChange}
            onConnect={editor.onConnect}
            isValidConnection={editor.isValidConnection}
            onSelectNode={editor.setSelectedNodeId}
            onDropNewNode={editor.addNodeAtPosition}
          />
        </ReactFlowProvider>

        <NodeConfigPanel
          selectedNode={editor.selectedNode}
          metadata={editor.metadata}
          validationErrors={editor.validation.errors}
          onUpdateNodeData={editor.updateNodeData}
          onDeleteNode={editor.deleteNode}
          onUpdateMetadata={editor.updateMetadata}
        />
      </div>

      {testModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b px-5 py-3.5">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Dry-Run Workflow Test
                </h3>
                <p className="text-xs text-slate-500">
                  Simulates graph routing and conditions without executing real
                  actions.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTestModalOpen(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700">
                  Sample Trigger Input (JSON)
                </label>
                <textarea
                  rows={5}
                  value={sampleInputText}
                  onChange={(e) => setSampleInputText(e.target.value)}
                  className="w-full rounded-md border px-3 py-2 font-mono text-xs"
                />
              </div>

              {dryRunResult && (
                <div className="space-y-2 rounded-lg border bg-slate-50 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-800">
                      Simulation Trace ({dryRunResult.steps.length} steps)
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        dryRunResult.valid && !dryRunResult.error
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-red-100 text-red-800"
                      }`}
                    >
                      {dryRunResult.valid && !dryRunResult.error
                        ? "Passed"
                        : "Failed"}
                    </span>
                  </div>

                  {dryRunResult.error && (
                    <p className="text-xs text-red-700">{dryRunResult.error}</p>
                  )}

                  <div className="space-y-2">
                    {dryRunResult.steps.map((step, idx) => (
                      <div
                        key={`${step.nodeId}-${idx}`}
                        className="rounded border bg-white p-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-800">
                            {idx + 1}. {step.nodeName} ({step.nodeType})
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                            {step.status}
                          </span>
                        </div>
                        {step.note && (
                          <p className="mt-1 text-[11px] text-slate-500">
                            {step.note}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 border-t px-5 py-3">
              <button
                type="button"
                onClick={() => setTestModalOpen(false)}
                className="rounded-md border px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => void handleRunTest()}
                disabled={editor.isTesting}
                className="rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {editor.isTesting ? "Running..." : "Run Dry Test"}
              </button>
            </div>
          </div>
        </div>
      )}

      {executeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b px-5 py-3.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Execute Workflow (Phase 4 Engine)
              </h3>
              <button
                type="button"
                onClick={() => setExecuteModalOpen(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              {editor.metadata.status !== "published" && (
                <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                  This workflow is currently{" "}
                  <strong>{editor.metadata.status}</strong>. Running it will
                  automatically publish and save it first.
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700">
                  Conversation Context
                </label>
                <select
                  value={selectedConversationId}
                  onChange={(e) => setSelectedConversationId(e.target.value)}
                  className="w-full rounded-md border px-2.5 py-1.5 text-xs"
                >
                  <option value="">Create new conversation automatically</option>
                  {conversations.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700">
                  Trigger Input (JSON)
                </label>
                <textarea
                  rows={4}
                  value={executeInputText}
                  onChange={(e) => setExecuteInputText(e.target.value)}
                  className="w-full rounded-md border px-3 py-2 font-mono text-xs"
                />
              </div>

              {lastExecution && (
                <div
                  className={`rounded-md border p-3 text-xs ${
                    lastExecution.status === "failed"
                      ? "border-red-200 bg-red-50 text-red-900"
                      : lastExecution.status === "completed"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                        : "border-slate-200 bg-slate-50 text-slate-900"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold">
                      Execution Status: {lastExecution.status}
                    </p>
                    <div className="flex items-center gap-2">
                      {lastExecution.status === "awaiting_approval" &&
                        executionDetails?.pendingApproval?.approvalId && (
                          <button
                            type="button"
                            onClick={() => void handleApproveAndResume()}
                            disabled={isResuming}
                            className="rounded bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                          >
                            {isResuming ? "Resuming..." : "Approve & Resume"}
                          </button>
                        )}
                      <span className="font-mono text-[11px]">
                        {lastExecution.executionId}
                      </span>
                    </div>
                  </div>

                  {executionDetails &&
                    executionDetails.nodeExecutions.length > 0 && (
                      <div className="mt-2 max-h-48 space-y-1.5 overflow-y-auto border-t border-black/10 pt-2">
                        {executionDetails.nodeExecutions.map((node) => (
                          <div
                            key={node.node_id}
                            className="rounded border border-black/10 bg-white/80 p-2"
                          >
                            <div className="flex items-center justify-between font-mono text-[11px]">
                              <span>
                                {node.node_id} ({node.node_type})
                              </span>
                              <span className="font-semibold">
                                {node.status}
                              </span>
                            </div>
                            {node.error !== undefined && node.error !== null && (
                              <pre className="mt-1 overflow-x-auto text-[11px] text-red-700">
                                {JSON.stringify(node.error, null, 2)}
                              </pre>
                            )}
                            {node.output !== undefined &&
                              node.output !== null && (
                                <pre className="mt-1 max-h-24 overflow-auto text-[11px] text-slate-700">
                                  {JSON.stringify(node.output, null, 2)}
                                </pre>
                              )}
                          </div>
                        ))}
                      </div>
                    )}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 border-t px-5 py-3">
              <button
                type="button"
                onClick={() => setExecuteModalOpen(false)}
                className="rounded-md border px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => void handleRunExecution()}
                disabled={editor.isExecuting}
                className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {editor.isExecuting ? "Queueing..." : "Execute Workflow"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
