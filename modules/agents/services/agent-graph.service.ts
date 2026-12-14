import "server-only";

import { Command } from "@langchain/langgraph";
import { createBasicAgentGraph } from "@/modules/agents/graphs/basic-agent.graph";
import {
  postgresCheckpointer,
  setupPostgresCheckpointer,
} from "@/modules/agents/checkpointer/postgres-checkpointer";
import type {
  AgentStateType,
  AgentStateUpdate,
} from "@/modules/agents/state/agent-state";

const agentGraph = createBasicAgentGraph(postgresCheckpointer);

let initializationPromise: Promise<void> | undefined;

/**
 * Initializes persistent graph storage before graph operations.
 */
async function ensureGraphInitialized(): Promise<void> {
  if (!initializationPromise) {
    initializationPromise = setupPostgresCheckpointer().catch((error) => {
      initializationPromise = undefined;
      throw error;
    });
  }

  await initializationPromise;
}

/**
 * Resumes a paused agent execution using its original checkpoint thread.
 */
export async function resumeAgentExecution(
    threadId: string,
    approvalId: string,
    approved: boolean,
) {
  await ensureGraphInitialized();

  const config = {
    configurable: {
      thread_id: threadId,
    },
  };

  const checkpoint = await agentGraph.getState(config);

  const hasMatchingInterrupt = checkpoint.tasks.some((task) =>
    task.interrupts?.some(
      (item) => item.value?.approvalId === approvalId,
    ),
  );

  if (!hasMatchingInterrupt) {
    const state = checkpoint.values;

    if (
      state.pendingApprovalId === null &&
      ["completed", "cancelled"].includes(state.status)
    ) {
      // The previous request already resumed this execution.
      return state;
    }

    throw new Error(
      "No matching pending approval was found for this execution.",
    );
  }

  return agentGraph.invoke(
    new Command({
      resume: { approved },
    }),
    config,
  );
}

export interface StreamAgentExecutionInput {
  userId: string;
  conversationId: string;
  userInstruction: string;
  threadId: string;
}

export type AgentStreamEvent =
  | {
      type: "chunk";
      text: string;
      node: string;
    }
  | {
      type: "update";
      node: string;
      state: AgentStateUpdate;
    }
  | {
      type: "done";
      state: AgentStateType;
    };

function extractChunkText(chunk: unknown): string {
  if (!chunk || typeof chunk !== "object") {
    return "";
  }

  const message = chunk as {
    content?: unknown;
    text?: unknown;
    tool_calls?: unknown[];
    tool_call_chunks?: unknown[];
  };

  // Skip internal tool-calling chunks so raw tool JSON is not streamed to users.
  if (
    (Array.isArray(message.tool_calls) && message.tool_calls.length > 0) ||
    (Array.isArray(message.tool_call_chunks) &&
      message.tool_call_chunks.length > 0)
  ) {
    return "";
  }

  if (typeof message.content === "string") {
    return message.content;
  }

  if (Array.isArray(message.content)) {
    return message.content
      .map((part) => {
        if (typeof part === "string") return part;
        if (
          part &&
          typeof part === "object" &&
          "text" in part &&
          typeof (part as { text?: unknown }).text === "string"
        ) {
          return (part as { text: string }).text;
        }
        return "";
      })
      .join("");
  }

  if (typeof message.text === "string") {
    return message.text;
  }

  return "";
}

const STREAMABLE_RESPONSE_NODES = new Set(["callGemini", "verifyResults"]);

/**
 * Streams agent execution using LangGraph's `messages` and `updates` modes.
 * Yields incremental text chunks for user-facing model responses along with
 * per-node state updates and the final checkpoint state.
 */
export async function* streamAgentExecution(
  input: StreamAgentExecutionInput,
): AsyncGenerator<AgentStreamEvent> {
  await ensureGraphInitialized();

  const config = {
    configurable: {
      thread_id: input.threadId,
    },
  };

  const initialState: AgentStateType = {
    userId: input.userId,
    conversationId: input.conversationId,
    userInstruction: input.userInstruction,
    objective: "",
    plan: null,
    currentStep: 0,
    completedStepIds: [],
    toolCalls: [],
    plannedToolExecutions: [],
    pendingToolCall: null,
    pendingApprovalId: null,
    toolResults: [],
    errors: [],
    status: "idle",
    finalResponse: "",
  };

  const stream = await agentGraph.stream(initialState, {
    ...config,
    streamMode: ["messages", "updates"],
  });

  for await (const [mode, payload] of stream) {
    if (mode === "messages" && Array.isArray(payload)) {
      const [chunk, metadata] = payload as [
        unknown,
        { langgraph_node?: string } | undefined,
      ];
      const node = metadata?.langgraph_node ?? "";

      if (STREAMABLE_RESPONSE_NODES.has(node)) {
        const text = extractChunkText(chunk);

        if (text) {
          yield {
            type: "chunk",
            text,
            node,
          };
        }
      }
    } else if (mode === "updates" && payload && typeof payload === "object") {
      for (const [node, stateUpdate] of Object.entries(
        payload as Record<string, AgentStateUpdate>,
      )) {
        if (node === "__interrupt__") {
          continue;
        }

        yield {
          type: "update",
          node,
          state: stateUpdate,
        };
      }
    }
  }

  const finalSnapshot = await agentGraph.getState(config);

  yield {
    type: "done",
    state: finalSnapshot.values,
  };
}