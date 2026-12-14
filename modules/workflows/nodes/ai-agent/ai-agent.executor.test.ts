
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AgentStateType } from "@/modules/agents/state/agent-state";

import { streamAgentExecution } from "@/modules/agents/services/agent-graph.service";

import { AIAgentNodeExecutor } from "./ai-agent.executor";

vi.mock("@/modules/agents/services/agent-graph.service", () => ({
  streamAgentExecution: vi.fn(),
}));

const USER_ID = "550e8400-e29b-41d4-a716-446655440000";
const CONVERSATION_ID = "550e8400-e29b-41d4-a716-446655440001";
const THREAD_ID = "workflow-thread-123";

const executor = new AIAgentNodeExecutor();

const node = {
  id: "ai-agent-1",
  name: "Analyze Customer",
  type: "ai_agent",
  position: { x: 0, y: 0 },
  config: {
    instruction: "Analyze the customer",
    streamResponse: false,
  },
} as never;

const context = {} as never;

const createState = (
  overrides: Partial<AgentStateType> = {},
): AgentStateType =>
  ({
    userId: USER_ID,
    conversationId: CONVERSATION_ID,
    userInstruction: "Analyze the customer",
    objective: "Customer analysis",
    plan: null,
    currentStep: 0,
    completedStepIds: [],
    toolCalls: [],
    plannedToolExecutions: [],
    pendingToolCall: null,
    pendingApprovalId: null,
    toolResults: [],
    errors: [],
    status: "completed",
    finalResponse: "Customer analysis completed",
    ...overrides,
  }) as AgentStateType;

async function* doneEvent(state: AgentStateType) {
  yield {
    type: "done" as const,
    state,
  };
}

function mockAgentState(state: AgentStateType) {
  vi.mocked(streamAgentExecution).mockReturnValue(
    doneEvent(state) as ReturnType<typeof streamAgentExecution>,
  );
}

describe("AIAgentNodeExecutor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("executes the agent and returns completed output", async () => {
    mockAgentState(createState());

    const result = await executor.execute(
      node,
      {
        userId: USER_ID,
        conversationId: CONVERSATION_ID,
        threadId: THREAD_ID,
      },
      context,
    );

    expect(result).toEqual({
      status: "completed",
      output: {
        finalResponse: "Customer analysis completed",
        status: "completed",
        threadId: THREAD_ID,
      },
    });

    expect(streamAgentExecution).toHaveBeenCalledWith({
      userId: USER_ID,
      conversationId: CONVERSATION_ID,
      userInstruction: "Analyze the customer",
      threadId: THREAD_ID,
    });
  });

  it("rejects invalid input without starting the agent", async () => {
    const result = await executor.execute(
      node,
      {
        userId: "invalid",
        conversationId: CONVERSATION_ID,
        threadId: THREAD_ID,
      },
      context,
    );

    expect(result.status).toBe("failed");

    if (result.status === "failed") {
      expect(result.error?.code).toBe("INVALID_AI_AGENT_INPUT");
    }

    expect(streamAgentExecution).not.toHaveBeenCalled();
  });

  it("returns a recoverable error when no final state is emitted", async () => {
    vi.mocked(streamAgentExecution).mockReturnValue(
      (async function* () {})() as ReturnType<typeof streamAgentExecution>,
    );

    const result = await executor.execute(
      node,
      {
        userId: USER_ID,
        conversationId: CONVERSATION_ID,
        threadId: THREAD_ID,
      },
      context,
    );

    expect(result.status).toBe("failed");

    if (result.status === "failed") {
      expect(result.error?.code).toBe("AI_AGENT_NO_FINAL_STATE");
      expect(result.error?.recoverable).toBe(true);
    }
  });

  it("pauses when the agent requires approval", async () => {
    mockAgentState(
      createState({
        status: "awaiting_approval",
        pendingApprovalId: "approval-123",
        pendingToolCall: {
          id: "tool-call-123",
          name: "task_creator",
          arguments: {},
        },
      }),
    );

    const result = await executor.execute(
      node,
      {
        userId: USER_ID,
        conversationId: CONVERSATION_ID,
        threadId: THREAD_ID,
      },
      context,
    );

    expect(result).toEqual({
      status: "awaiting_approval",
      pendingApproval: {
        approvalId: "approval-123",
        toolCallId: "tool-call-123",
        threadId: THREAD_ID,
      },
    });
  });

  it("fails when approval details are missing", async () => {
    mockAgentState(
      createState({
        status: "awaiting_approval",
        pendingApprovalId: null,
        pendingToolCall: null,
      }),
    );

    const result = await executor.execute(
      node,
      {
        userId: USER_ID,
        conversationId: CONVERSATION_ID,
        threadId: THREAD_ID,
      },
      context,
    );

    expect(result.status).toBe("failed");

    if (result.status === "failed") {
      expect(result.error?.code).toBe("AI_AGENT_MISSING_APPROVAL");
    }
  });

  it("pauses when the agent needs clarification", async () => {
    mockAgentState(
      createState({
        status: "waiting_for_clarification",
        finalResponse: "Which customer should I analyze?",
      }),
    );

    const result = await executor.execute(
      node,
      {
        userId: USER_ID,
        conversationId: CONVERSATION_ID,
        threadId: THREAD_ID,
      },
      context,
    );

    expect(result).toEqual({
      status: "waiting_for_clarification",
      clarificationQuestion: "Which customer should I analyze?",
    });
  });

  it("returns an error when the agent fails", async () => {
    mockAgentState(
      createState({
        status: "failed",
        finalResponse: "Agent execution failed",
      }),
    );

    const result = await executor.execute(
      node,
      {
        userId: USER_ID,
        conversationId: CONVERSATION_ID,
        threadId: THREAD_ID,
      },
      context,
    );

    expect(result.status).toBe("failed");

    if (result.status === "failed") {
      expect(result.error?.code).toBe("AI_AGENT_EXECUTION_FAILED");
      expect(result.error?.message).toBe("Agent execution failed");
    }
  });

  it("handles stream execution errors", async () => {
    vi.mocked(streamAgentExecution).mockImplementation(() => {
      throw new Error("Agent service unavailable");
    });

    const result = await executor.execute(
      node,
      {
        userId: USER_ID,
        conversationId: CONVERSATION_ID,
        threadId: THREAD_ID,
      },
      context,
    );

    expect(result.status).toBe("failed");

    if (result.status === "failed") {
      expect(result.error?.code).toBe("AI_AGENT_NODE_EXECUTION_FAILED");
      expect(result.error?.message).toBe("Agent service unavailable");
      expect(result.error?.recoverable).toBe(true);
    }
  });
});
