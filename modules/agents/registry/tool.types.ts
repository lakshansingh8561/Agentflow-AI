
import type { z } from "zod";

/**
 * Risk classification used to describe the potential impact
 * of executing an agent tool.
 */
export type ToolRiskLevel = "low" | "medium" | "high";

/**
 * Tool permissions describe the access required by a tool.
 * Resource-specific permissions can be introduced as tools grow.
 */
export type ToolPermission = string;

/**
 * Context supplied to a tool during execution.
 */
export interface ToolExecutionContext {
  userId: string;
  conversationId: string;
  signal?: AbortSignal;
}

/**
 * Metadata used by the agent to understand and discover available tools.
 */
export interface AgentToolMetadata {
  name: string;
  description: string;
  category: string;
  tags: string[];
  riskLevel: ToolRiskLevel;
  requiredPermissions: ToolPermission[];
  requiresApproval: boolean;
}

/**
 * Common interface implemented by every agent tool.
 */
export interface AgentTool<
  TInput extends z.ZodType = z.ZodType,
  TOutput extends z.ZodType = z.ZodType,
> {
     metadata: AgentToolMetadata;
     
  /** Schema used to validate tool arguments. */
  inputSchema: TInput;

  /** Schema used to validate the tool result. */
  outputSchema: TOutput;

  /** Tool execution handler. */
  execute(
    input: z.infer<TInput>,
    context: ToolExecutionContext,
  ): Promise<z.infer<TOutput>>;
}


export interface ToolExecutionContext {
  userId: string;
  conversationId: string;
  threadId?: string;
  signal?: AbortSignal;
}
