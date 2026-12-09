import { prisma } from "./lib/prisma";
import { closeSharedRedis } from "./lib/redis";
import { ensureDefaultEndpoint } from "./lib/seed";
import { closeQueues } from "./queues/webhookQueue";
import { startWebhookWorker } from "./workers/webhookWorker";

async function waitForDatabaseAndSeed(maxAttempts = 15, delayMs = 2000): Promise<void> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await ensureDefaultEndpoint();
      return;
    } catch (err) {
      if (attempt === maxAttempts) {
        throw err;
      }
      console.warn(
        `[Worker] Waiting for database schema/connection (attempt ${attempt}/${maxAttempts})...`
      );
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

async function bootstrapWorker() {
  await waitForDatabaseAndSeed();
  const worker = startWebhookWorker();
  console.log("[Worker] LockstepQ standalone BullMQ worker running.");

  const shutdown = async (signal: string) => {
    console.log(`[Worker] Received ${signal}, shutting down gracefully...`);
    await worker.close().catch(() => undefined);
    await closeQueues();
    await closeSharedRedis();
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

bootstrapWorker().catch((err) => {
  console.error("[Worker] Fatal startup error:", err);
  process.exit(1);
});
