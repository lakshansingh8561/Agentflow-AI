
import "server-only";

import { Prisma } from "@/lib/generated/prisma/client";
import { withUser } from "@/lib/security/with-user";

import { WorkflowDefinitionSchema } from "../definitions/workflow.schema";
import type { WorkflowDefinition } from "../definitions/workflow.types";
import type { WorkflowExecutionContext } from "../execution/execution.context";
import type {
  NodeExecutionRecord,
  WorkflowExecutionState,
  WorkflowExecutionStatus,
} from "../execution/execution.types";

function toJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function toOptionalJson(
  value: unknown,
): Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (value === null) {
    return Prisma.JsonNull;
  }

  return toJson(value);
}

function serializeContext(
  context: WorkflowExecutionContext,
): Prisma.InputJsonValue {
  // AbortSignal is runtime-only and must not be persisted.
  const { signal: _signal, ...persistedContext } = context;

  return toJson(persistedContext);
}

export interface SaveWorkflowDefinitionInput {
  userId: string;
  workflow: WorkflowDefinition;
  workspaceId?: string | null;
}

export async function saveWorkflowDefinition(
  input: SaveWorkflowDefinitionInput,
): Promise<WorkflowDefinition> {
  const { userId, workflow, workspaceId } = input;

  const definition = WorkflowDefinitionSchema.parse(workflow);

  return withUser(userId, async (tx) => {
    const existing = await tx.workflows.findFirst({
      where: {
        id: definition.id,
        user_id: userId,
      },
      select: {
        id: true,
      },
    });

    const data = {
      name: definition.name,
      description: definition.description ?? null,
      version: definition.version,
      status: definition.status,
      definition: toJson(definition),
      updated_at: new Date(),
      ...(workspaceId !== undefined
        ? { workspace_id: workspaceId }
        : {}),
    };

    if (existing) {
      await tx.workflows.update({
        where: {
          id: existing.id,
        },
        data,
      });
    } else {
      await tx.workflows.create({
        data: {
          id: definition.id,
          user_id: userId,
          workspace_id: workspaceId ?? null,
          ...data,
        },
      });
    }

    return definition;
  });
}

export async function getWorkflowDefinition(
  workflowId: string,
  userId: string,
): Promise<WorkflowDefinition | null> {
  return withUser(userId, async (tx) => {
    const record = await tx.workflows.findFirst({
      where: {
        id: workflowId,
        user_id: userId,
      },
      select: {
        definition: true,
      },
    });

    if (!record) {
      return null;
    }

    return WorkflowDefinitionSchema.parse(record.definition);
  });
}

export interface WorkflowSummary {
  id: string;
  name: string;
  description: string | null;
  version: number;
  status: WorkflowDefinition["status"];
  workspaceId: string | null;
  nodeCount: number;
  edgeCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ListWorkflowDefinitionsInput {
  userId: string;
  workspaceId?: string;
  status?: WorkflowDefinition["status"];
  search?: string;
}

export async function listWorkflowDefinitions(
  input: ListWorkflowDefinitionsInput,
): Promise<WorkflowSummary[]> {
  const { userId, workspaceId, status, search } = input;

  return withUser(userId, async (tx) => {
    const records = await tx.workflows.findMany({
      where: {
        user_id: userId,
        ...(workspaceId ? { workspace_id: workspaceId } : {}),
        ...(status ? { status } : {}),
        ...(search && search.trim().length > 0
          ? {
              name: {
                contains: search.trim(),
                mode: "insensitive",
              },
            }
          : {}),
      },
      orderBy: { updated_at: "desc" },
      select: {
        id: true,
        name: true,
        description: true,
        version: true,
        status: true,
        workspace_id: true,
        definition: true,
        created_at: true,
        updated_at: true,
      },
    });

    return records.map((record) => {
      const def = record.definition as {
        nodes?: unknown[];
        edges?: unknown[];
      } | null;

      return {
        id: record.id,
        name: record.name,
        description: record.description,
        version: record.version,
        status: record.status as WorkflowDefinition["status"],
        workspaceId: record.workspace_id,
        nodeCount: Array.isArray(def?.nodes) ? def.nodes.length : 0,
        edgeCount: Array.isArray(def?.edges) ? def.edges.length : 0,
        createdAt: record.created_at.toISOString(),
        updatedAt: record.updated_at.toISOString(),
      };
    });
  });
}

export async function deleteWorkflowDefinition(
  workflowId: string,
  userId: string,
): Promise<boolean> {
  return withUser(userId, async (tx) => {
    const result = await tx.workflows.deleteMany({
      where: {
        id: workflowId,
        user_id: userId,
      },
    });

    return result.count > 0;
  });
}

export interface CreateWorkflowExecutionRecordInput {
  workflow: WorkflowDefinition;
  context: WorkflowExecutionContext;
  state: WorkflowExecutionState;
  triggerInput?: unknown;
  workspaceId?: string | null;
}

export async function createWorkflowExecutionRecord(
  input: CreateWorkflowExecutionRecordInput,
): Promise<void> {
  const { workflow, context, state, triggerInput, workspaceId } = input;

  if (
    state.executionId !== context.executionId ||
    state.workflowId !== workflow.id ||
    context.workflowId !== workflow.id ||
    state.userId !== context.userId
  ) {
    throw new Error("Workflow execution data does not match.");
  }

  await withUser(context.userId, async (tx) => {
    await tx.workflow_executions.create({
      data: {
        id: state.executionId,
        workflow_id: workflow.id,
        workflow_version: workflow.version,
        user_id: context.userId,
        conversation_id: context.conversationId,
        workspace_id: workspaceId ?? null,
        status: state.status,
        context: serializeContext(context),
        state: toJson(state),
        workflow_definition: toJson(workflow),
        ...(triggerInput !== undefined
          ? {
              trigger_input:
                triggerInput === null
                  ? Prisma.JsonNull
                  : toJson(triggerInput),
            }
          : {}),
        started_at: state.startedAt
          ? new Date(state.startedAt)
          : null,
        completed_at: state.completedAt
          ? new Date(state.completedAt)
          : null,
      },
    });
  });
}

export async function getWorkflowExecutionRecord(
  executionId: string,
  userId: string,
) {
  return withUser(userId, async (tx) => {
    return tx.workflow_executions.findFirst({
      where: {
        id: executionId,
        user_id: userId,
      },
    });
  });
}

export interface UpdateWorkflowExecutionRecordInput {
  executionId: string;
  userId: string;
  context: WorkflowExecutionContext;
  state: WorkflowExecutionState;
  latestNode?: NodeExecutionRecord;
}

async function upsertNodeExecutionInTx(
  tx: Prisma.TransactionClient,
  userId: string,
  executionId: string,
  nodeRecord: NodeExecutionRecord,
): Promise<void> {
  const existing = await tx.workflow_node_executions.findFirst({
    where: {
      execution_id: executionId,
      node_id: nodeRecord.nodeId,
      user_id: userId,
    },
    select: {
      id: true,
    },
  });

  const inputJson = toOptionalJson(nodeRecord.input);
  const outputJson = toOptionalJson(nodeRecord.output);
  const errorJson = toOptionalJson(nodeRecord.error);

  const data = {
    node_type: nodeRecord.nodeType,
    status: nodeRecord.status,
    ...(inputJson !== undefined ? { input: inputJson } : {}),
    ...(outputJson !== undefined ? { output: outputJson } : {}),
    ...(errorJson !== undefined ? { error: errorJson } : {}),
    attempts: nodeRecord.attempts,
    max_attempts: nodeRecord.maxAttempts ?? 1,
    idempotency_key: nodeRecord.idempotencyKey ?? null,
    started_at: nodeRecord.startedAt ? new Date(nodeRecord.startedAt) : null,
    completed_at: nodeRecord.completedAt
      ? new Date(nodeRecord.completedAt)
      : null,
    next_retry_at: nodeRecord.nextRetryAt
      ? new Date(nodeRecord.nextRetryAt)
      : null,
    updated_at: new Date(),
  };

  if (existing) {
    await tx.workflow_node_executions.update({
      where: {
        id: existing.id,
      },
      data,
    });
  } else {
    await tx.workflow_node_executions.create({
      data: {
        execution_id: executionId,
        user_id: userId,
        node_id: nodeRecord.nodeId,
        ...data,
      },
    });
  }
}

export async function upsertWorkflowNodeExecution(
  userId: string,
  executionId: string,
  nodeRecord: NodeExecutionRecord,
): Promise<void> {
  await withUser(userId, async (tx) => {
    await upsertNodeExecutionInTx(tx, userId, executionId, nodeRecord);
  });
}

export async function updateWorkflowExecutionRecord(
  input: UpdateWorkflowExecutionRecordInput,
): Promise<void> {
  const { executionId, userId, context, state, latestNode } = input;

  if (
    executionId !== state.executionId ||
    userId !== state.userId ||
    executionId !== context.executionId ||
    userId !== context.userId
  ) {
    throw new Error("Workflow execution ownership or ID mismatch.");
  }

  await withUser(userId, async (tx) => {
    const result = await tx.workflow_executions.updateMany({
      where: {
        id: executionId,
        user_id: userId,
      },
      data: {
        status: state.status,
        context: serializeContext(context),
        state: toJson(state),
        started_at: state.startedAt
          ? new Date(state.startedAt)
          : null,
        completed_at: state.completedAt
          ? new Date(state.completedAt)
          : null,
        updated_at: new Date(),
      },
    });

    if (result.count !== 1) {
      throw new Error(
        "Workflow execution was not found or could not be updated.",
      );
    }

    if (latestNode) {
      await upsertNodeExecutionInTx(tx, userId, executionId, latestNode);
    } else if (state.nodeExecutions.length > 0) {
      for (const nodeRecord of state.nodeExecutions) {
        await upsertNodeExecutionInTx(tx, userId, executionId, nodeRecord);
      }
    }
  });
}

export async function getWorkflowNodeExecutions(
  executionId: string,
  userId: string,
) {
  return withUser(userId, async (tx) => {
    return tx.workflow_node_executions.findMany({
      where: {
        execution_id: executionId,
        user_id: userId,
      },
      orderBy: [{ started_at: "asc" }, { created_at: "asc" }],
    });
  });
}

export async function getWorkflowExecutionWithNodes(
  executionId: string,
  userId: string,
) {
  return withUser(userId, async (tx) => {
    return tx.workflow_executions.findFirst({
      where: {
        id: executionId,
        user_id: userId,
      },
      include: {
        node_executions: {
          orderBy: [{ started_at: "asc" }, { created_at: "asc" }],
        },
      },
    });
  });
}

export interface ListWorkflowExecutionsInput {
  userId: string;
  workflowId?: string;
  conversationId?: string;
  status?: WorkflowExecutionStatus;
  limit?: number;
  offset?: number;
}

export async function listWorkflowExecutions(
  input: ListWorkflowExecutionsInput,
) {
  const { userId, workflowId, conversationId, status } = input;
  const limit = Math.min(Math.max(input.limit ?? 20, 1), 100);
  const offset = Math.max(input.offset ?? 0, 0);

  return withUser(userId, async (tx) => {
    const where: Prisma.workflow_executionsWhereInput = {
      user_id: userId,
      ...(workflowId ? { workflow_id: workflowId } : {}),
      ...(conversationId ? { conversation_id: conversationId } : {}),
      ...(status ? { status } : {}),
    };

    const [items, total] = await Promise.all([
      tx.workflow_executions.findMany({
        where,
        orderBy: { created_at: "desc" },
        take: limit,
        skip: offset,
        select: {
          id: true,
          workflow_id: true,
          workflow_version: true,
          conversation_id: true,
          workspace_id: true,
          status: true,
          started_at: true,
          completed_at: true,
          created_at: true,
          updated_at: true,
          state: true,
        },
      }),
      tx.workflow_executions.count({ where }),
    ]);

    return {
      items,
      total,
      limit,
      offset,
    };
  });
}
