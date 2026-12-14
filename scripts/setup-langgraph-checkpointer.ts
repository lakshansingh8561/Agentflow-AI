import "dotenv/config";

import { Pool } from "pg";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";

async function main() {
  const connectionString =
    process.env.LANGGRAPH_CHECKPOINT_DATABASE_URL;

  if (!connectionString) {
    throw new Error(
      "LANGGRAPH_CHECKPOINT_DATABASE_URL is missing.",
    );
  }

  const pool = new Pool({
    connectionString,
    max: 1,
    connectionTimeoutMillis: 10_000,
    application_name: "agentflow-checkpoint-setup",
  });

  try {
    const checkpointer = new PostgresSaver(
      pool,
      undefined,
      {
        schema: "agentflow_checkpoints",
      },
    );

    await checkpointer.setup();

    console.log(
      "LangGraph PostgreSQL checkpoint setup completed successfully.",
    );
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error("LangGraph checkpoint setup failed:", error);
  process.exitCode = 1;
});