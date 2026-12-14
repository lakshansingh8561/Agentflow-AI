
import { describe, expect, it, vi } from "vitest";

const { plannerInvokeMock, agentInvokeMock } = vi.hoisted(() => ({
  plannerInvokeMock: vi.fn(),
  agentInvokeMock: vi.fn(),
}));;

vi.mock("@/modules/ai/providers/gemini.provider", () => ({
  geminiProvider: {},
}));

vi.mock("@/modules/agents/providers/gemini-chat.model", () => ({
  geminiChatModel: {
    invoke: plannerInvokeMock,
  },
}));

vi.mock("@/modules/agents/providers/gemini-agent.model", () => ({
  createGeminiAgentModel: () => ({
    invoke: agentInvokeMock,
  }),
  geminiAgentModel: {
    invoke: agentInvokeMock,
  },
}));

import { basicAgentTestGraph as basicAgentGraph } from "./basic-agent.test-graph";

describe("Basic Agent Graph Timeout", () => {
  it("should record an error when Gemini execution times out", async () => {
    plannerInvokeMock.mockResolvedValueOnce({
      text: JSON.stringify({
        objective: "Test timeout handling",
        steps: [
          {
            id: "step-1",
            description: "Process the user's request.",
            dependsOn: [],
            requiredTools: [],
          },
        ],
        requiresClarification: false,
        clarificationQuestion: null,
      }),
    });

    agentInvokeMock.mockRejectedValueOnce(
      new Error("The operation was aborted due to timeout"),
    );

    const result = await basicAgentGraph.invoke({
      userId: "test-user",
      conversationId: "test-conversation",
      userInstruction: "Test timeout handling",
      objective: "",
      plan: null,
      currentStep: 0,
      toolCalls: [],
      toolResults: [],
      completedStepIds: [],
      plannedToolExecutions: [],
      pendingToolCall: null,
      pendingApprovalId: null,
      errors: [],
      status: "idle",
      finalResponse: "",
    });

    expect(plannerInvokeMock).toHaveBeenCalledTimes(1);
    expect(agentInvokeMock).toHaveBeenCalledTimes(1);
    expect(result.status).toBe("failed");
    expect(result.errors).toContainEqual(
      expect.objectContaining({
        code: "AGENT_EXECUTION_FAILED",
        recoverable: false,
      }),
    );
  });
});
