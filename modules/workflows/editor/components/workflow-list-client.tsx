"use client";

import { Plus, Search, Trash2, Workflow } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import type { WorkflowSummary } from "@/modules/workflows/persistence/workflow.repository";

interface WorkflowListClientProps {
  initialWorkflows: WorkflowSummary[];
}

export function WorkflowListClient({
  initialWorkflows,
}: WorkflowListClientProps) {
  const router = useRouter();
  const [workflows, setWorkflows] =
    useState<WorkflowSummary[]>(initialWorkflows);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [creating, setCreating] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workflows.filter((wf) => {
      if (statusFilter !== "all" && wf.status !== statusFilter) {
        return false;
      }
      if (q && !wf.name.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [search, statusFilter, workflows]);

  async function handleCreateWorkflow() {
    setCreating(true);
    try {
      const id = `wf-${Date.now().toString(36)}`;
      const starter = {
        id,
        name: "Untitled Workflow",
        version: 1,
        status: "draft" as const,
        settings: {},
        nodes: [
          {
            id: `trigger-${Date.now().toString(36)}`,
            name: "Manual Trigger",
            type: "trigger" as const,
            position: { x: 240, y: 100 },
            config: { triggerType: "manual" as const },
          },
        ],
        edges: [],
      };

      const res = await fetch("/api/workflows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workflow: starter }),
      });
      const data = (await res.json()) as {
        success: boolean;
        error?: string;
      };

      if (!res.ok || !data.success) {
        toast.error(data.error ?? "Failed to create workflow.");
        return;
      }

      router.push(`/workflows/${id}`);
    } catch {
      toast.error("Network error while creating workflow.");
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(workflowId: string, name: string) {
    if (!window.confirm(`Delete workflow "${name}"? This cannot be undone.`)) {
      return;
    }

    try {
      const res = await fetch(`/api/workflows/${workflowId}`, {
        method: "DELETE",
      });
      const data = (await res.json()) as { success: boolean; error?: string };

      if (!res.ok || !data.success) {
        toast.error(data.error ?? "Failed to delete workflow.");
        return;
      }

      setWorkflows((prev) => prev.filter((w) => w.id !== workflowId));
      toast.success("Workflow deleted.");
    } catch {
      toast.error("Network error while deleting workflow.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Workflows
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Build, validate, test, and execute visual AI automation workflows.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleCreateWorkflow()}
          disabled={creating}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          {creating ? "Creating..." : "New Workflow"}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[240px] flex-1 max-w-sm">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search workflows..."
            className="w-full rounded-lg border bg-white py-2 pl-9 pr-3 text-sm"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border bg-white px-3 py-2 text-sm"
        >
          <option value="all">All statuses</option>
          <option value="draft">Draft</option>
          <option value="published">Published</option>
          <option value="archived">Archived</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed bg-white py-16 text-center">
          <Workflow className="h-10 w-10 text-slate-300" />
          <h3 className="mt-3 text-sm font-semibold text-slate-900">
            No workflows found
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            Create your first visual workflow to get started.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((wf) => (
            <div
              key={wf.id}
              className="flex flex-col justify-between rounded-xl border bg-white p-5 shadow-2xs transition hover:border-slate-300"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <Link
                    href={`/workflows/${wf.id}`}
                    className="text-base font-semibold text-slate-900 hover:underline"
                  >
                    {wf.name}
                  </Link>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${
                      wf.status === "published"
                        ? "bg-emerald-100 text-emerald-800"
                        : wf.status === "archived"
                          ? "bg-slate-100 text-slate-600"
                          : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {wf.status}
                  </span>
                </div>

                {wf.description && (
                  <p className="mt-1.5 line-clamp-2 text-xs text-slate-500">
                    {wf.description}
                  </p>
                )}
              </div>

              <div className="mt-4 flex items-center justify-between border-t pt-3 text-xs text-slate-500">
                <span>
                  {wf.nodeCount} nodes · {wf.edgeCount} edges · v{wf.version}
                </span>

                <div className="flex items-center gap-2">
                  <Link
                    href={`/workflows/${wf.id}`}
                    className="rounded-md border px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Edit
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleDelete(wf.id, wf.name)}
                    title="Delete workflow"
                    className="rounded-md p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
