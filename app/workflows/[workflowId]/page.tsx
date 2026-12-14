import { notFound, redirect } from "next/navigation";

import { getCurrentUser } from "@/lib/security/auth";
import { WorkflowEditorShell } from "@/modules/workflows/editor/components/workflow-editor-shell";
import { getWorkflowDefinition } from "@/modules/workflows/persistence/workflow.repository";

export const instant = false;

interface WorkflowEditorPageProps {
  params: Promise<{ workflowId: string }>;
}

export default async function WorkflowEditorPage({
  params,
}: WorkflowEditorPageProps) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const { workflowId } = await params;
  const workflow = await getWorkflowDefinition(workflowId, user.id);

  if (!workflow) {
    notFound();
  }

  return (
    <div className="-m-3 sm:-m-4 md:-m-8">
      <WorkflowEditorShell initialWorkflow={workflow} />
    </div>
  );
}
