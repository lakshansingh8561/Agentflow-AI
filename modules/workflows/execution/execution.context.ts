/**
 * Shared context available to workflow node executors.
 */
export interface WorkflowExecutionContext {
  // Workflow execution identity.
  executionId: string;
  workflowId: string;
  workflowVersion: number;

  // Authenticated user and conversation context.
  userId: string;
  conversationId: string;
  threadId?: string;

  // Shared workflow input variables.
  variables: Record<string, unknown>;

  // Cancellation support.
  signal?: AbortSignal;
}