
/**
 * Possible execution statuses of an AgentFlow agent.
 */

/**
 * Possible execution statuses of an AgentFlow agent.
 */
export type AgentStatus =
  | "idle"
  | "planning"
  | "awaiting_approval"
  | "waiting_for_clarification"
  | "executing"
  | "verifying"
  | "retrying"
  | "completed"
  | "failed"
  | "cancelled";

/**
 * Represents a tool requested by the agent.
 */
export interface AgentToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

/**
 * Represents the result returned by a tool.
 */
export interface AgentToolResult {
  toolCallId: string;
  toolName: string;
  success: boolean;
  result?: unknown;
  error?: string;
}

/**
 * Represents an error encountered during agent execution.
 */
export interface AgentError {
  code?: string;
  message: string;
  step?: number;
  recoverable: boolean;
}

export interface PlannedToolExecution {
  stepId: string;
  toolCallId: string;
}
