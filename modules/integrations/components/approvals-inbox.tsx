"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  RefreshCw,
  ShieldAlert,
  XCircle,
} from "lucide-react";

interface PendingApprovalItem {
  id: string;
  toolCallId: string;
  toolName: string;
  status: string;
  conversationId: string;
  threadId: string | null;
  preview: {
    toolName?: string;
    description?: string;
    riskLevel?: string;
    category?: string;
    arguments?: Record<string, unknown>;
  } | null;
  expiresAt: string;
  createdAt: string;
  source: "workflow" | "agent_chat";
  executionId: string | null;
  workflowId: string | null;
  workflowName: string | null;
  nodeId: string | null;
}

export function ApprovalsInbox() {
  const [approvals, setApprovals] = useState<PendingApprovalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const fetchApprovals = useCallback(async () => {
    const res = await fetch("/api/approvals");
    const data = (await res.json()) as {
      success: boolean;
      approvals?: PendingApprovalItem[];
      error?: string;
    };
    if (data.success) {
      setApprovals(data.approvals ?? []);
    } else {
      setBanner({
        type: "error",
        text: data.error ?? "Failed to load pending approvals.",
      });
    }
  }, []);

  const loadApprovals = useCallback(async () => {
    setLoading(true);
    try {
      await fetchApprovals();
    } catch {
      setBanner({ type: "error", text: "Failed to load pending approvals." });
    } finally {
      setLoading(false);
    }
  }, [fetchApprovals]);

  useEffect(() => {
    let active = true;
    fetch("/api/approvals")
      .then((res) =>
        res.json() as Promise<{
          success: boolean;
          approvals?: PendingApprovalItem[];
          error?: string;
        }>,
      )
      .then((data) => {
        if (!active) return;
        if (data.success) {
          setApprovals(data.approvals ?? []);
        } else {
          setBanner({
            type: "error",
            text: data.error ?? "Failed to load pending approvals.",
          });
        }
      })
      .catch(() => {
        if (active) {
          setBanner({
            type: "error",
            text: "Failed to load pending approvals.",
          });
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleDecision(
    item: PendingApprovalItem,
    decision: "approve" | "reject",
  ) {
    setBusyId(item.id);
    setBanner(null);
    try {
      let res: Response;
      if (item.source === "workflow" && item.executionId) {
        const endpoint =
          decision === "approve"
            ? `/api/workflows/executions/${item.executionId}/resume`
            : `/api/workflows/executions/${item.executionId}/reject`;
        res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ approvalId: item.id }),
        });
      } else {
        res = await fetch(
          `/api/agents/approvals/${item.id}/${decision}`,
          { method: "POST" },
        );
      }

      const data = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !data.success) {
        setBanner({
          type: "error",
          text: data.error ?? `Failed to ${decision} request.`,
        });
      } else {
        setBanner({
          type: "success",
          text:
            decision === "approve"
              ? item.source === "workflow"
                ? "Approved and queued workflow resumption."
                : "Approved and resumed AI agent execution."
              : "Action rejected.",
        });
        await loadApprovals();
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">
            Human Approvals
          </h1>
          <p className="mt-1 text-sm text-gray-600">
            Review and approve or reject sensitive external actions requested by
            AI agents and paused workflows.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadApprovals()}
          className="inline-flex items-center gap-2 rounded-lg border bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          <RefreshCw className="h-4 w-4" />
          Refresh
        </button>
      </div>

      {banner && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm ${
            banner.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          {banner.text}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-gray-500">Loading pending approvals...</p>
      ) : approvals.length === 0 ? (
        <div className="rounded-xl border bg-white p-8 text-center">
          <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-500" />
          <h2 className="mt-3 font-semibold text-gray-900">
            No pending approvals
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            When an agent or workflow requests a sensitive action (such as
            sending an email or posting to Slack), it will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {approvals.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border bg-white p-5 shadow-xs"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                      <ShieldAlert className="h-3.5 w-3.5" />
                      {item.preview?.riskLevel ?? "high"} risk
                    </span>
                    <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-700">
                      {item.source === "workflow"
                        ? `Workflow: ${item.workflowName ?? item.workflowId}`
                        : "AI Agent Chat"}
                    </span>
                  </div>
                  <h2 className="mt-2 font-mono text-sm font-semibold text-gray-900">
                    {item.toolName}
                  </h2>
                  {item.preview?.description && (
                    <p className="mt-1 text-sm text-gray-600">
                      {item.preview.description}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => void handleDecision(item, "approve")}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {item.source === "workflow"
                      ? "Approve & Resume"
                      : "Approve"}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => void handleDecision(item, "reject")}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Reject
                  </button>
                </div>
              </div>

              {item.preview?.arguments && (
                <pre className="mt-3 overflow-x-auto rounded-lg bg-gray-50 p-3 text-xs text-gray-800">
                  {JSON.stringify(item.preview.arguments, null, 2)}
                </pre>
              )}

              <div className="mt-3 flex items-center gap-4 text-xs text-gray-500">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" />
                  Expires: {new Date(item.expiresAt).toLocaleString()}
                </span>
                {item.nodeId && <span>Node: {item.nodeId}</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
