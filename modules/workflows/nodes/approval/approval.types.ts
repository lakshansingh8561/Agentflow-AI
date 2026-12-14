import type { z } from "zod";

import type {
  ApprovalNodeConfigSchema,
  ApprovalNodeInputSchema,
  ApprovalNodeOutputSchema,
} from "@/modules/workflows/nodes/approval/approval.schema";

export type ApprovalNodeConfig = z.infer<
  typeof ApprovalNodeConfigSchema
>;

export type ApprovalNodeInput = z.infer<
  typeof ApprovalNodeInputSchema
>;

export type ApprovalNodeOutput = z.infer<
  typeof ApprovalNodeOutputSchema
>;