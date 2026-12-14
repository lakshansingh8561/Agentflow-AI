import "server-only";

import type { z } from "zod";
import type {
  AgentTool,
  ToolExecutionContext,
  ToolRiskLevel,
} from "@/modules/agents/registry/tool.types";
import { getActiveIntegrationForProvider } from "../core/integration.repository";
import { resolveValidCredentials } from "../core/oauth.service";
import type {
  IntegrationProvider,
  IntegrationRuntimeContext,
} from "../core/integration.types";

export interface CreateIntegrationToolOptions<
  TInput extends z.ZodType,
  TOutput extends z.ZodType,
> {
  name: string;
  description: string;
  provider: IntegrationProvider;
  tags: string[];
  riskLevel: ToolRiskLevel;
  requiredPermissions: string[];
  requiresApproval: boolean;
  inputSchema: TInput;
  outputSchema: TOutput;
  handler: (
    ctx: IntegrationRuntimeContext,
    input: z.infer<TInput>,
  ) => Promise<z.infer<TOutput>>;
}

/**
 * Reusable adapter factory that wraps any external integration connector action
 * into a standard `AgentTool` usable by both LangGraph agents and Workflow nodes.
 */
export function createIntegrationTool<
  TInput extends z.ZodType,
  TOutput extends z.ZodType,
>(options: CreateIntegrationToolOptions<TInput, TOutput>): AgentTool<TInput, TOutput> {
  return {
    metadata: {
      name: options.name,
      description: options.description,
      category: `integration:${options.provider}`,
      tags: options.tags,
      riskLevel: options.riskLevel,
      requiredPermissions: options.requiredPermissions,
      requiresApproval: options.requiresApproval,
    },
    inputSchema: options.inputSchema,
    outputSchema: options.outputSchema,
    async execute(
      input: z.infer<TInput>,
      context: ToolExecutionContext,
    ): Promise<z.infer<TOutput>> {
      const parsedRecord =
        typeof input === "object" && input !== null
          ? (input as Record<string, unknown>)
          : {};
      const integrationId =
        typeof parsedRecord.integrationId === "string" &&
        parsedRecord.integrationId.trim().length > 0
          ? parsedRecord.integrationId.trim()
          : undefined;

      const integration = await getActiveIntegrationForProvider(
        context.userId,
        options.provider,
        integrationId,
      );

      const credentials = await resolveValidCredentials(
        integration,
        context.userId,
      );

      const runtimeCtx: IntegrationRuntimeContext = {
        userId: context.userId,
        integrationId: integration.id,
        provider: integration.provider,
        mode: integration.mode,
        config: integration.config,
        credentials,
      };

      return options.handler(runtimeCtx, input);
    },
  };
}
