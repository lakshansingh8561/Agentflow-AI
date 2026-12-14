import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  streamMock,
  getStateMock,
  setupPostgresCheckpointerMock,
} = vi.hoisted(() => ({
  streamMock: vi.fn(),
  getStateMock: vi.fn(),
  setupPostgresCheckpointerMock: vi.fn(),
}));

vi.mock("@/modules/agents/graphs/basic-agent.graph", () => ({
  createBasicAgentGraph: () => ({
    stream: streamMock,
    getState: getStateMock,
    invoke: vi.fn(),
  }),
}));

vi.mock("@/modules/agents/checkpointer/postgres-checkpointer", () => ({
  postgresCheckpointer: {},
  setupPostgresCheckpointer: setupPostgresCheckpointerMock,
}));

import {
  streamAgentExecution,
  type AgentStreamEvent,
} from "./agent-graph.service";

describe("streamAgentExecution", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupPostgresCheckpointerMock.mockResolvedValue(undefined);
  });

  it("streams response chunks, filters tool calls and non-response nodes, and emits updates and done", async () => {
    async function* mockLangGraphStream() {
      // Internal planner node messages should not be streamed as user-facing chunks.
      yield [
        "messages",
        [{ content: '{"objective":"test"}' }, { langgraph_node: "planTask" }],
      ];
      // Tool-call chunks in callGemini should be filtered out.
      yield [
        "messages",
        [
          {
            content: "",
            tool_call_chunks: [{ name: "database_reader", args: "{}" }],
          },
          { langgraph_node: "callGemini" },
        ],
      ];
      // Node state update.
      yield [
        "updates",
        {
          callGemini: { status: "executing" },
        },
      ];
      // Interrupt metadata should be skipped cleanly.
      yield [
        "updates",
        {
          __interrupt__: [{ value: { approvalId: "approval-1" } }],
        },
      ];
      // Final response chunks from verifyResults should be yielded.
      yield [
        "messages",
        [{ content: "Hello " }, { langgraph_node: "verifyResults" }],
      ];
      yield [
        "messages",
        [
          { content: [{ text: "world!" }] },
          { langgraph_node: "verifyResults" },
        ],
      ];
      yield [
        "updates",
        {
          verifyResults: { status: "completed", finalResponse: "Hello world!" },
        },
      ];
    }

    streamMock.mockResolvedValueOnce(mockLangGraphStream());
    getStateMock.mockResolvedValueOnce({
      values: {
        userId: "user-1",
        conversationId: "conv-1",
        userInstruction: "Hi",
        objective: "Greet",
        plan: null,
        currentStep: 1,
        completedStepIds: [],
        toolCalls: [],
        plannedToolExecutions: [],
        pendingToolCall: null,
        pendingApprovalId: null,
        toolResults: [],
        errors: [],
        status: "completed",
        finalResponse: "Hello world!",
      },
    });

    const events: AgentStreamEvent[] = [];

    for await (const event of streamAgentExecution({
      userId: "user-1",
      conversationId: "conv-1",
      userInstruction: "Hi",
      threadId: "thread-1",
    })) {
      events.push(event);
    }

    expect(setupPostgresCheckpointerMock).toHaveBeenCalledTimes(1);
    expect(streamMock).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "user-1",
        conversationId: "conv-1",
        userInstruction: "Hi",
        status: "idle",
      }),
      {
        configurable: { thread_id: "thread-1" },
        streamMode: ["messages", "updates"],
      },
    );

    expect(events).toEqual([
      {
        type: "update",
        node: "callGemini",
        state: { status: "executing" },
      },
      {
        type: "chunk",
        text: "Hello ",
        node: "verifyResults",
      },
      {
        type: "chunk",
        text: "world!",
        node: "verifyResults",
      },
      {
        type: "update",
        node: "verifyResults",
        state: { status: "completed", finalResponse: "Hello world!" },
      },
      {
        type: "done",
        state: expect.objectContaining({
          status: "completed",
          finalResponse: "Hello world!",
        }),
      },
    ]);
  });
});
