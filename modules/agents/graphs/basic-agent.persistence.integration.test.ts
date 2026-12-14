import "dotenv/config";

import { afterAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";

import { basicAgentGraph } from "./basic-agent.production.graph";
import {
  postgresCheckpointer,
  setupPostgresCheckpointer,
} from "@/modules/agents/checkpointer/postgres-checkpointer";

describe("Basic Agent Graph Persistence", () => {
  afterAll(async () => {
    await postgresCheckpointer.end();
  });

  it(
    "should save and retrieve agent execution state from PostgreSQL",
    async () => {
      if (!process.env.GEMINI_API_KEY) {
        throw new Error("GEMINI_API_KEY is missing from .env");
      }

      if (!process.env.LANGGRAPH_CHECKPOINT_DATABASE_URL) {
        throw new Error(
          "LANGGRAPH_CHECKPOINT_DATABASE_URL is missing from .env",
        );
      }

      await setupPostgresCheckpointer();

      const threadId = `agentflow-test-${randomUUID()}`;

      const config = {
        configurable: {
          thread_id: threadId,
        },
      };

      const result = await basicAgentGraph.invoke(
        {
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
        },
        config,
      );

      console.log(
        "PERSISTENCE GRAPH RESULT:",
        JSON.stringify(result, null, 2),
      );
      expect(result.status).toBe("completed");
      expect(result.finalResponse.trim().length).toBeGreaterThan(0);

      const savedState = await basicAgentGraph.getState(config);

      expect(savedState.values.status).toBe("completed");
      expect(savedState.values.finalResponse).toBe(
        result.finalResponse,
      );
    },
    60000,
  );
});