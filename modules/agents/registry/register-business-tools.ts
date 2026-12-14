
import { toolRegistry } from "@/modules/agents/registry/tool-registry";

import { customerAnalyzerTool } from "@/modules/agents/tools/customer-analyzer/customer-analyzer.tool";
import { customerSearchTool } from "@/modules/agents/tools/customer-search/customer-search.tool";
import { databaseReaderTool } from "@/modules/agents/tools/database-reader/database-reader.tool";
import { emailGeneratorTool } from "@/modules/agents/tools/email-generator/email-generator.tool";
import { taskCreatorTool } from "@/modules/agents/tools/task-creator/task-creator.tool";
import { documentSearchTool } from "@/modules/knowledge-base/tools/document-search.tool";
import { INTEGRATION_TOOLS } from "@/modules/integrations/tools/integration-tools";

/**
 * Registers the initial business tools.
 *
 * Registration is idempotent so importing this module through
 * multiple agent services does not cause duplicate registration errors.
 */
export function registerBusinessTools(): void {
  const businessTools = [
    customerSearchTool,
    customerAnalyzerTool,
    emailGeneratorTool,
    taskCreatorTool,
    databaseReaderTool,
    documentSearchTool,
    ...INTEGRATION_TOOLS,
  ];

  for (const businessTool of businessTools) {
    const toolName = businessTool.metadata.name;

    if (!toolRegistry.has(toolName)) {
      toolRegistry.register(businessTool);
    }
  }
}
