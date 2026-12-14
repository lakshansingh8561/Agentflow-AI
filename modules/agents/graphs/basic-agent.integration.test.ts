
import "dotenv/config";

import { describe, it, expect } from "vitest";

describe("Basic Agent Graph Integration", () => {
  it(
    "should invoke Gemini and return a response through LangGraph",
    async () => {
      
      if (!process.env.GEMINI_API_KEY) {
        throw new Error("GEMINI_API_KEY is missing from .env");
      }

      // Dynamically import after loading environment variables.
      const { basicAgentTestGraph: basicAgentGraph } = await import("./basic-agent.test-graph");

      const result = await basicAgentGraph.invoke({
            userId: "test-user",
            conversationId: "test-conversation",
            userInstruction:
                "Explain three important elements of a successful business.",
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
        
        expect(result.finalResponse).toBeDefined();
        expect(result.finalResponse.trim().length).toBeGreaterThan(0);
        expect(result.status).toBe("completed");
    },
    60000,
  );

  it("should stop execution when the maximum step limit is reached", async () => {
  const { basicAgentTestGraph: basicAgentGraph } =
  await import("./basic-agent.test-graph");

  const result = await basicAgentGraph.invoke({
    userId: "test-user",
    conversationId: "test-conversation",
    userInstruction: "Test execution limit",
    objective: "",
    plan: null,
    currentStep: 10,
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

  expect(result.status).toBe("failed");
  expect(result.errors).toContainEqual(
    expect.objectContaining({
      code: "MAX_STEPS_EXCEEDED",
    }),
  );
});
});
