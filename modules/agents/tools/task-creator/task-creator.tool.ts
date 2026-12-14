import { withUser } from "@/lib/security/with-user";
import type { AgentTool } from "@/modules/agents/registry/tool.types";

import {
  TaskCreatorInputSchema,
  TaskCreatorOutputSchema,
} from "./task-creator.schema";

export const taskCreatorTool: AgentTool<
  typeof TaskCreatorInputSchema,
  typeof TaskCreatorOutputSchema
> = {
  metadata: {
    name: "task_creator",
    description:
      "Create a follow-up business task within an authorized workspace, optionally associated with a customer.",
    category: "tasks",
    tags: ["task", "create", "follow-up", "business", "database"],
    riskLevel: "medium",
    requiredPermissions: ["tasks:create"],
    requiresApproval: true,
  },

  inputSchema: TaskCreatorInputSchema,
  outputSchema: TaskCreatorOutputSchema,

  async execute(input, context) {
    return withUser(context.userId, async (tx) => {
      const task = await tx.tasks.create({
        data: {
          workspace_id: input.workspaceId,
          customer_id: input.customerId ?? null,
          created_by: context.userId,
          title: input.title,
          description: input.description ?? null,
          priority: input.priority,
          ...(input.dueAt
            ? { due_at: new Date(input.dueAt) }
            : {}),
        },
        select: {
          id: true,
          workspace_id: true,
          customer_id: true,
          title: true,
          description: true,
          priority: true,
          status: true,
          due_at: true,
          created_at: true,
        },
      });

      return {
        id: task.id,
        workspaceId: task.workspace_id,
        customerId: task.customer_id,
        title: task.title,
        description: task.description,
        priority: task.priority as "low" | "medium" | "high",
        status: task.status as
          | "pending"
          | "in_progress"
          | "completed"
          | "cancelled",
        dueAt: task.due_at,
        createdAt: task.created_at,
      };
    });
  },
};