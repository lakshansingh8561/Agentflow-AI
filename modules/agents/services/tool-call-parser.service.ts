
import "server-only";

import { AIMessage } from "@langchain/core/messages";

import { toolRegistry } from "@/modules/agents/registry/tool-registry";
import type { AgentToolCall } from "@/modules/agents/types/agent.types";

export interface ToolCallParsingResult {
  toolCalls: AgentToolCall[];
  errors: Array<{
    toolCallId: string;
    toolName: string;
    message: string;
  }>;
}

/**
 * Parses and validates Gemini tool-call requests.
 *
 * This service validates tool names and arguments but never executes tools.
 */
export function parseToolCalls(message: AIMessage): ToolCallParsingResult {

  const toolCalls: AgentToolCall[] = [];
  const errors: ToolCallParsingResult["errors"] = [];

  // Preserve parsing errors returned by LangChain.
  for (const invalidCall of message.invalid_tool_calls ?? []) {
    errors.push({
      toolCallId: invalidCall.id ?? "unknown",
      toolName: invalidCall.name ?? "unknown",
      message: invalidCall.error ?? "Gemini returned an invalid tool call.",
    });
  }

  for (const call of message.tool_calls ?? []) {
    const toolCallId = call.id ?? "unknown";

    if (!toolRegistry.has(call.name)) {
      errors.push({
        toolCallId,
        toolName: call.name,
        message: `Unknown tool: ${call.name}`,
      });

      continue;
    }

    try {
      const registeredTool = toolRegistry.get(call.name);
      const validatedArguments = registeredTool.inputSchema.parse(call.args);

      toolCalls.push({
        id: toolCallId,
        name: call.name,
        arguments: validatedArguments as Record<string, unknown>,
      });
    } catch (error) {
      errors.push({
        toolCallId,
        toolName: call.name,
        message:
          error instanceof Error
            ? error.message
            : "Tool arguments failed validation.",
      });
    }
  }

  return { toolCalls, errors };
}
