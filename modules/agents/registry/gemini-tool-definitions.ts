
import type { StructuredToolParams } from "@langchain/core/tools";

import { toolRegistry } from "@/modules/agents/registry/tool-registry";
import { registerBusinessTools } from "@/modules/agents/registry/register-business-tools";

/**
 * Converts registered business tools into definitions that Gemini
 * can use to generate structured tool-call requests.
 *
 * This only exposes tool names, descriptions, and input schemas.
 * It does not execute the tools.
 */
export function getGeminiToolDefinitions(
  toolNames?: string[],
): StructuredToolParams[] {
  registerBusinessTools();

  const registeredTools = toolRegistry.getAll();

  // Expose only the tools required by the current plan step when specified.
  const selectedTools = toolNames
    ? registeredTools.filter((tool) =>
        toolNames.includes(tool.metadata.name),
      )
    : registeredTools;

  return selectedTools.map((agentTool) => ({
    name: agentTool.metadata.name,
    description: agentTool.metadata.description,
    schema: agentTool.inputSchema,
  }));
}
