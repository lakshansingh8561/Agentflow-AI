/**
 * AgentFlow AI Conversation Types
 *
 * Defines the data contracts used by the conversation
 * management and message persistence services.
 */

export type ConversationRole = "user" | "assistant" | "system";

/**
 * Input used when creating a conversation message.
 */
export interface ConversationMessageInput {
  role: ConversationRole;
  content: string;
  structuredOutput?: Record<string, unknown> | null;
}

/**
 * Message format used to provide conversation context to AI.
 */
export interface ConversationContextMessage {
  role: ConversationRole;
  content: string;
}

/**
 * Basic conversation information.
 */
export interface ConversationSummary {
  id: string;
  title: string;
  model: string;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Complete conversation information with message history.
 */
export interface ConversationDetail extends ConversationSummary {
  messages: Array<{
    id: string;
    role: ConversationRole;
    content: string;
    structuredOutput: unknown | null;
    createdAt: Date;
  }>;
}