import "server-only";

import { geminiChatModel } from "@/modules/agents/providers/gemini-chat.model";
import { getGeminiToolDefinitions } from "@/modules/agents/registry/gemini-tool-definitions";

/**
 * Creates a Gemini agent model with tools restricted to the
 * tools required by the current plan step.
 */
export function createGeminiAgentModel(toolNames?: string[]) {
  const toolDefinitions = getGeminiToolDefinitions(toolNames);

  // Use the base model when the current step requires no tools.
  if (toolDefinitions.length === 0) {
    return geminiChatModel;
  }

  return geminiChatModel.bindTools(toolDefinitions);
}

/**
 * Default Gemini agent model.
 *
 * Retained for backward compatibility with existing callers.
 */
export const geminiAgentModel = createGeminiAgentModel();