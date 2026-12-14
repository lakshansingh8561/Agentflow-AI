
import { z } from "zod";

import { withUser } from "@/lib/security/with-user";
import type { AgentTool } from "@/modules/agents/registry/tool.types";

// Validate supported customer search filters.
const CustomerSearchInputSchema = z.object({
  workspaceId: z.string().uuid(),

  name: z.string().trim().min(1).optional(),
  email: z.string().trim().min(1).optional(),
  company: z.string().trim().min(1).optional(),
  phone: z.string().trim().min(1).optional(),

  limit: z.number().int().min(1).max(100).default(20),
  offset: z.number().int().min(0).default(0),
}).refine(
  (input) =>
    Boolean(
      input.name ||
      input.email ||
      input.company ||
      input.phone
    ),
  {
    message: "At least one customer search filter is required.",
  },
);

// Define the structured customer search result.
const CustomerSearchOutputSchema = z.object({
  customers: z.array(
    z.object({
      id: z.string().uuid(),
      name: z.string(),
      email: z.string().nullable(),
      phone: z.string().nullable(),
      company: z.string().nullable(),
      notes: z.string().nullable(),
      createdAt: z.date(),
    }),
  ),
  count: z.number().int().nonnegative(),
  limit: z.number().int(),
  offset: z.number().int(),
});

export const customerSearchTool: AgentTool<
  typeof CustomerSearchInputSchema,
  typeof CustomerSearchOutputSchema
> = {
  metadata: {
    name: "customer_search",
    description:
      "Search customer records by name, email, company, or phone within an authorized workspace.",
    category: "customers",
    tags: ["customer", "search", "database", "business"],
    riskLevel: "low",
    requiredPermissions: ["customers:read"],
    requiresApproval: false,
  },

  inputSchema: CustomerSearchInputSchema,
  outputSchema: CustomerSearchOutputSchema,

  async execute(input, context) {
    return withUser(context.userId, async (tx) => {
      // RLS enforces workspace membership independently of this filter.
      const where = {
        workspace_id: input.workspaceId,

        ...(input.name && {
          name: {
            contains: input.name,
            mode: "insensitive" as const,
          },
        }),

        ...(input.email && {
          email: {
            contains: input.email,
            mode: "insensitive" as const,
          },
        }),

        ...(input.company && {
          company: {
            contains: input.company,
            mode: "insensitive" as const,
          },
        }),

        ...(input.phone && {
          phone: {
            contains: input.phone,
          },
        }),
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
        customers: customers.map((customer) => ({
          id: customer.id,
          name: customer.name,
          email: customer.email,
          phone: customer.phone,
          company: customer.company,
          notes: customer.notes,
          createdAt: customer.created_at,
        })),
        count,
        limit: input.limit,
        offset: input.offset,
      };
    });
  },
};
