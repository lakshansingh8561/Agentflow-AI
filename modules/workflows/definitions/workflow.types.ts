import type { z } from "zod";

import {
  NonIdempotentPolicySchema,
  WorkflowDefinitionSchema,
  WorkflowEdgeSchema,
  WorkflowNodePositionSchema,
  WorkflowNodeSchema,
  WorkflowNodeTypeSchema,
  WorkflowRetryPolicySchema,
  WorkflowSettingsSchema,
} from "./workflow.schema";

/**
 * Retry policy configuration for workflows and nodes.
 */
export type WorkflowRetryPolicy = z.infer<
  typeof WorkflowRetryPolicySchema
>;

/**
 * Behavior for non-idempotent nodes during retry or crash recovery.
 */
export type NonIdempotentPolicy = z.infer<
  typeof NonIdempotentPolicySchema
>;

/**
 * Supported workflow node types.
 */
export type WorkflowNodeType = z.infer<
  typeof WorkflowNodeTypeSchema
>;

/**
 * Workflow node position.
 */
export type WorkflowNodePosition = z.infer<
  typeof WorkflowNodePositionSchema
>;

/**
 * Individual workflow node.
 */
export type WorkflowNode = z.infer<
  typeof WorkflowNodeSchema
>;

/**
 * Connection between workflow nodes.
 */
export type WorkflowEdge = z.infer<
  typeof WorkflowEdgeSchema
>;

/**
 * Workflow execution settings.
 */
export type WorkflowSettings = z.infer<
  typeof WorkflowSettingsSchema
>;

/**
 * Complete workflow definition.
 */
export type WorkflowDefinition = z.infer<
  typeof WorkflowDefinitionSchema
>;