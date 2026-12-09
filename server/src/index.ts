import { Worker } from "bullmq";
import { createApp } from "./app";
import { env } from "./lib/env";
import { prisma } from "./lib/prisma";
import { closeSharedRedis } from "./lib/redis";
import { ensureDefaultEndpoint } from "./lib/seed";
import { closeQueues } from "./queues/webhookQueue";
import { startWebhookWorker } from "./workers/webhookWorker";

async function bootstrap() {
  await ensureDefaultEndpoint();
  console.log("[Server] Default endpoint seeded/verified.");

  const app = createApp();
  let embeddedWorker: Worker | null = null;

  if (env.runEmbeddedWorker) {
    embeddedWorker = startWebhookWorker();
    console.log("[Server] Embedded BullMQ worker started (RUN_EMBEDDED_WORKER=true).");
  }

  const server = app.listen(env.port, () => {
    console.log(`[Server] LockstepQ API listening on port ${env.port}`);
  });

  const shutdown = async (signal: string) => {
    console.log(`[Server] Received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      if (embeddedWorker) {
        await embeddedWorker.close().catch(() => undefined);
      }
      await closeQueues();
      await closeSharedRedis();
      await prisma.$disconnect();
      process.exit(0);
    });
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

bootstrap().catch((err) => {
  console.error("[Server] Fatal startup error:", err);
  process.exit(1);
});
