import { withUser } from "@/lib/security/with-user";
import type { AgentTool } from "@/modules/agents/registry/tool.types";

import {
  DatabaseReaderInputSchema,
  DatabaseReaderOutputSchema,
} from "./database-reader.schema";

export const databaseReaderTool: AgentTool<
  typeof DatabaseReaderInputSchema,
  typeof DatabaseReaderOutputSchema
> = {
  metadata: {
    name: "database_reader",
    description:
      "Read customer or task records from an authorized workspace with pagination and optional record ID filtering.",
    category: "database",
    tags: ["database", "read", "customers", "tasks", "business"],
    riskLevel: "low",
    requiredPermissions: ["database:read"],
    requiresApproval: false,
  },

  inputSchema: DatabaseReaderInputSchema,
  outputSchema: DatabaseReaderOutputSchema,

  async execute(input, context) {
    return withUser(context.userId, async (tx) => {
      // Keep customer queries restricted to the selected workspace.
      if (input.resource === "customers") {
        const where = {
          workspace_id: input.workspaceId,
          ...(input.recordId && { id: input.recordId }),
        };

        const [customers, count] = await Promise.all([
          tx.customers.findMany({
            where,
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
              company: true,
              notes: true,
              created_at: true,
            },
            orderBy: {
              created_at: "desc",
            },
            take: input.limit,
            skip: input.offset,
          }),

          tx.customers.count({ where }),
        ]);

        return {
          resource: "customers" as const,
          customers: customers.map((customer) => ({
            id: customer.id,
            name: customer.name,
            email: customer.email,
            phone: customer.phone,
            company: customer.company,
            notes: customer.notes,
            createdAt: customer.created_at,
          })),
          tasks: [],
          count,
          limit: input.limit,
          offset: input.offset,
        };
      }

      // Keep task queries restricted to the selected workspace.
      const where = {
        workspace_id: input.workspaceId,
        ...(input.recordId && { id: input.recordId }),
      };

      const [tasks, count] = await Promise.all([
        tx.tasks.findMany({
          where,
          select: {
            id: true,
            customer_id: true,
            title: true,
            description: true,
            priority: true,
            status: true,
            due_at: true,
            created_at: true,
          },
          orderBy: {
            created_at: "desc",
          },
          take: input.limit,
          skip: input.offset,
        }),

        tx.tasks.count({ where }),
      ]);

      return {
        resource: "tasks" as const,
        customers: [],
        tasks: tasks.map((task) => ({
          id: task.id,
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
        })),
        count,
        limit: input.limit,
        offset: input.offset,
      };
    });
  },
};