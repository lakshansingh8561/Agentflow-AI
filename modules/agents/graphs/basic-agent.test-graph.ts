import { createBasicAgentGraph } from "./basic-agent.graph";

/**
 * Test graph without PostgreSQL persistence.
 *
 * Keeps graph tests independent of database configuration.
 */
export const basicAgentTestGraph = createBasicAgentGraph();