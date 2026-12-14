import "dotenv/config";

import { closeWorkflowExecutionQueue } from "@/modules/workflows/queue/workflow-execution.queue";
import {
  closeWorkflowExecutionWorker,
  createWorkflowExecutionWorker,
} from "@/modules/workflows/queue/workflow-execution.worker";

async function main() {
  createWorkflowExecutionWorker();
  console.info("[workflow-worker] Background workflow worker started.");

  let shuttingDown = false;

  async function shutdown(signal: string) {
    if (shuttingDown) {
      return;
    }

    shuttingDown = true;
    console.info(`[workflow-worker] Received ${signal}, shutting down...`);

    await closeWorkflowExecutionWorker();
    await closeWorkflowExecutionQueue();
    process.exit(0);
  }

  process.on("SIGINT", () => {
    void shutdown("SIGINT");
  });

  process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
  });
}

main().catch((error: unknown) => {
  console.error("[workflow-worker] Failed to start worker:", error);
  process.exitCode = 1;
});
