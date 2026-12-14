
import { z } from "zod";

import { TriggerNodeConfigSchema } from "@/modules/workflows/nodes/trigger/trigger.schema";
import { AIAgentNodeConfigSchema } from "@/modules/workflows/nodes/ai-agent/ai-agent.schema";
import { ConditionNodeConfigSchema } from "@/modules/workflows/nodes/condition/condition.schema";
import { ActionNodeConfigSchema } from "@/modules/workflows/nodes/action/action.schema";
import { ApprovalNodeConfigSchema } from "@/modules/workflows/nodes/approval/approval.schema";

/**
 * Supported workflow node types.
 */
export const WorkflowNodeTypeSchema = z.enum([
  "trigger",
  "ai_agent",
  "condition",
  "action",
  "approval",
]);

/**
 * Defines a mapping from an output/input field to a value or
 * template reference.
 *
 * Example:
 * {
 *   customerName: "{{trigger.customer.name}}",
 *   customerEmail: "{{trigger.customer.email}}"
 * }
 */
export const WorkflowDataMappingSchema = z.record(
  z.string().trim().min(1),
  z.unknown(),
);

/**
 * Defines the visual position of a workflow node.
 */
export const WorkflowNodePositionSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
}).strict();

/**
 * Defines retry and exponential backoff policy for workflow or node execution.
 */
export const WorkflowRetryPolicySchema = z.object({
  maxRetries: z.number().int().min(0).max(10).default(2),
  initialDelayMs: z.number().int().positive().max(60000).default(1000),
  maxDelayMs: z.number().int().positive().max(300000).default(30000),
  backoffMultiplier: z.number().min(1).max(10).default(2),
  jitter: z.boolean().default(true),
}).strict();

/**
 * Defines behavior for non-idempotent nodes during retry or crash recovery.
 */
export const NonIdempotentPolicySchema = z.enum([
  "fail",
  "skip",
  "retry",
]);

/**
 * Common workflow node properties.
 */
const WorkflowNodeBaseSchema = {
  id: z.string().trim().min(1).max(128),
  name: z.string().trim().min(1).max(200),
  position: WorkflowNodePositionSchema.optional(),
  inputMapping: WorkflowDataMappingSchema.optional(),
  outputMapping: WorkflowDataMappingSchema.optional(),
  retryPolicy: WorkflowRetryPolicySchema.optional(),
  idempotent: z.boolean().optional(),
  nonIdempotentPolicy: NonIdempotentPolicySchema.optional(),
};

/**
 * Defines an individual workflow node.
 *
 * Every node type supports optional input and output mappings.
 */
export const WorkflowNodeSchema = z.discriminatedUnion("type", [
  z.object({
    ...WorkflowNodeBaseSchema,
    type: z.literal("trigger"),
    config: TriggerNodeConfigSchema,
  }).strict(),

  z.object({
    ...WorkflowNodeBaseSchema,
    type: z.literal("ai_agent"),
    config: AIAgentNodeConfigSchema,
  }).strict(),

  z.object({
    ...WorkflowNodeBaseSchema,
    type: z.literal("condition"),
    config: ConditionNodeConfigSchema,
  }).strict(),

  z.object({
    ...WorkflowNodeBaseSchema,
    type: z.literal("action"),
    config: ActionNodeConfigSchema,
  }).strict(),

  z.object({
    ...WorkflowNodeBaseSchema,
    type: z.literal("approval"),
    config: ApprovalNodeConfigSchema,
  }).strict(),
]);

/**
 * Defines a connection between two workflow nodes.
 */
export const WorkflowEdgeSchema = z.object({
  id: z.string().trim().min(1).max(128),
  source: z.string().trim().min(1).max(128),
  target: z.string().trim().min(1).max(128),
  sourceHandle: z.string().trim().min(1).optional(),
  targetHandle: z.string().trim().min(1).optional(),
}).strict();

/**
 * Defines workflow execution configuration.
 */
export const WorkflowSettingsSchema = z.object({
  executionTimeoutMs: z.number().int().positive().optional(),
  maxRetries: z.number().int().min(0).max(10).optional(),
  retryPolicy: WorkflowRetryPolicySchema.optional(),
  failureStrategy: z.enum([
    "stop",
    "continue",
  ]).optional(),
}).strict();

/**
 * Defines the complete workflow.
 */
export const WorkflowDefinitionSchema = z.object({
  id: z.string().trim().min(1).max(128),
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000).optional(),
  version: z.number().int().positive(),

  status: z.enum([
    "draft",
    "published",
    "archived",
  ]),

  nodes: z.array(WorkflowNodeSchema),
  edges: z.array(WorkflowEdgeSchema),
  settings: WorkflowSettingsSchema,
}).strict().superRefine((workflow, context) => {
  const nodeIds = new Set<string>();
  const edgeIds = new Set<string>();
  const connections = new Set<string>();

  workflow.nodes.forEach((node, index) => {
    if (nodeIds.has(node.id)) {
      context.addIssue({
        code: "custom",
        message: `Duplicate node ID: ${node.id}`,
        path: ["nodes", index, "id"],
      });
    }

    nodeIds.add(node.id);
  });

  workflow.edges.forEach((edge, index) => {
    if (edgeIds.has(edge.id)) {
      context.addIssue({
        code: "custom",
        message: `Duplicate edge ID: ${edge.id}`,
        path: ["edges", index, "id"],
      });
    }

    edgeIds.add(edge.id);

    if (!nodeIds.has(edge.source)) {
      context.addIssue({
        code: "custom",
        message: `Source node does not exist: ${edge.source}`,
        path: ["edges", index, "source"],
      });
    }

    if (!nodeIds.has(edge.target)) {
      context.addIssue({
        code: "custom",
        message: `Target node does not exist: ${edge.target}`,
        path: ["edges", index, "target"],
      });
    }

    if (edge.source === edge.target) {
      context.addIssue({
        code: "custom",
        message: "A workflow node cannot connect to itself.",
        path: ["edges", index],
      });
    }

    const connectionKey = JSON.stringify([
      edge.source,
      edge.target,
      edge.sourceHandle ?? null,
      edge.targetHandle ?? null,
    ]);

    if (connections.has(connectionKey)) {
      context.addIssue({
        code: "custom",
        message: "Duplicate workflow connection.",
        path: ["edges", index],
      });
    }

    connections.add(connectionKey);
  });
});
