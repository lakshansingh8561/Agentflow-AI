
import { Annotation } from "@langchain/langgraph";
import type { TaskPlan } from "@/modules/agents/schemas/task-plan.schema";

import type {
  AgentError,
  AgentStatus,
  AgentToolCall,
  AgentToolResult,
  PlannedToolExecution,
} from "@/modules/agents/types/agent.types";

/**
 * Centralized state shared across all agent execution nodes.
 *
 * Each LangGraph node reads the current state and returns
 * updates to the fields it modifies.
 */
export const AgentState = Annotation.Root({
  // Authenticated user and conversation context.
  userId: Annotation<string>(),
  conversationId: Annotation<string>(),

  // Original request and identified goal.
  userInstruction: Annotation<string>(),
  objective: Annotation<string>(),

  // Generated execution plan and current step.
  plan: Annotation<TaskPlan | null>(),
  currentStep: Annotation<number>(),

  // Plan steps that have passed their execution requirements.
  completedStepIds: Annotation<string[]>(),

  // Tool execution information.
  toolCalls: Annotation<AgentToolCall[]>(),
  // Associates requested tool calls with their planned task steps.
  plannedToolExecutions: Annotation<PlannedToolExecution[]>(),
  // Human approval information for pending tool execution.
  pendingToolCall: Annotation<AgentToolCall | null>(),
  pendingApprovalId: Annotation<string | null>(),
  toolResults: Annotation<AgentToolResult[]>(),

  // Execution errors and current status.
  errors: Annotation<AgentError[]>(),
  status: Annotation<AgentStatus>(),

  // Final response returned to the user.
  finalResponse: Annotation<string>(),
});

/**
 * Reusable TypeScript types inferred from the LangGraph state.
 */
export type AgentStateType = typeof AgentState.State;
export type AgentStateUpdate = typeof AgentState.Update;
