
import { NodeExecutorRegistry } from "./node-executor.registry";

import { TriggerNodeExecutor } from "@/modules/workflows/nodes/trigger/trigger.executor";
import { AIAgentNodeExecutor } from "@/modules/workflows/nodes/ai-agent/ai-agent.executor";
import { ConditionNodeExecutor } from "@/modules/workflows/nodes/condition/condition.executor";
import { ActionNodeExecutor } from "@/modules/workflows/nodes/action/action.executor";
import { ApprovalNodeExecutor } from "@/modules/workflows/nodes/approval/approval.executor";

/**
 * Creates the default registry containing all supported workflow nodes.
 */
export function createDefaultNodeExecutorRegistry(): NodeExecutorRegistry {
  const registry = new NodeExecutorRegistry();

  registry.register(new TriggerNodeExecutor());
  registry.register(new AIAgentNodeExecutor());
  registry.register(new ConditionNodeExecutor());
  registry.register(new ActionNodeExecutor());
  registry.register(new ApprovalNodeExecutor());

  return registry;
}
