import { redirect } from "next/navigation";

import { getCurrentUser } from "@/lib/security/auth";
import { WorkflowListClient } from "@/modules/workflows/editor/components/workflow-list-client";
import { listWorkflowDefinitions } from "@/modules/workflows/persistence/workflow.repository";

export const instant = false;

export default async function WorkflowsPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const workflows = await listWorkflowDefinitions({ userId: user.id });

  return <WorkflowListClient initialWorkflows={workflows} />;
}
