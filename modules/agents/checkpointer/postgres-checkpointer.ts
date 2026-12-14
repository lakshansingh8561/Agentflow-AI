
import "server-only";

import { Pool } from "pg";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";

const connectionString = process.env.LANGGRAPH_CHECKPOINT_DATABASE_URL;

if (!connectionString) {
  throw new Error(
    "LANGGRAPH_CHECKPOINT_DATABASE_URL is missing from environment variables.",
  );
}

// Keep checkpoint connections separate from Prisma and application queries.
const checkpointPool = new Pool({
  connectionString,
  max: 5,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
  application_name: "agentflow-langgraph-checkpointer",
});

checkpointPool.on("error", (error) => {
  console.error("Unexpected LangGraph checkpoint pool error:", error);
});

export const postgresCheckpointer = new PostgresSaver(
  checkpointPool,
  undefined,
  {
    schema: "agentflow_checkpoints",
  },
);

let setupPromise: Promise<void> | undefined;

/**
 * Initializes the LangGraph checkpoint schema and migrations once.
 * Concurrent callers share the same initialization promise.
 */
export function setupPostgresCheckpointer(): Promise<void> {
  if (!setupPromise) {
    setupPromise = postgresCheckpointer.setup().catch((error: unknown) => {
      setupPromise = undefined;
      throw error;
    });
  }

  return setupPromise;
}
