import "server-only";

import { postgresCheckpointer } from "@/modules/agents/checkpointer/postgres-checkpointer";
import { createBasicAgentGraph } from "./basic-agent.graph";

/**
 * Production graph with PostgreSQL checkpoint persistence.
 */
export const basicAgentGraph = createBasicAgentGraph(postgresCheckpointer);