
import type { AgentStatus } from "@/modules/agents/types/agent.types";

/**
 * Defines the allowed lifecycle transitions for an agent.
 *
 * Terminal states cannot transition to another state.
 * Clarification and approval are explicit waiting states.
 */
const ALLOWED_TRANSITIONS: Record<AgentStatus, readonly AgentStatus[]> = {
  idle: ["planning", "cancelled"],

  planning: [
    "awaiting_approval",
    "executing",
    "waiting_for_clarification",
    "retrying",
    "failed",
    "cancelled",
  ],

  awaiting_approval: ["executing", "failed", "cancelled"],

  executing: [
    "awaiting_approval",
    "verifying",
    "retrying",
    "failed",
    "cancelled",
  ],

  verifying: ["completed", "retrying", "failed", "cancelled"],

  retrying: ["planning", "executing", "failed", "cancelled"],

  waiting_for_clarification: ["planning", "cancelled"],

  completed: [],
  failed: [],
  cancelled: [],
};

/**
 * Checks whether an agent can move from one lifecycle status to another.
 */
export function canTransitionAgentState(
  currentStatus: AgentStatus,
  nextStatus: AgentStatus,
): boolean {
  return ALLOWED_TRANSITIONS[currentStatus].includes(nextStatus);
}

/**
 * Validates and returns the requested next status.
 *
 * Throws when the requested transition is not allowed.
 */
export function transitionAgentState(
  currentStatus: AgentStatus,
  nextStatus: AgentStatus,
): AgentStatus {
  if (!canTransitionAgentState(currentStatus, nextStatus)) {
    throw new Error(
      `Invalid agent state transition: ${currentStatus} -> ${nextStatus}.`,
    );
  }

  return nextStatus;
}
