import { Job, Worker } from "bullmq";
import { getBackoffDelayMs, getChaosConfig } from "../lib/chaos";
import { prisma } from "../lib/prisma";
import { createRedisConnection } from "../lib/redis";
import {
  getWebhookDlqQueue,
  WEBHOOK_DELIVERY_QUEUE,
  WebhookDeliveryJobData,
} from "../queues/webhookQueue";

const DELIVERY_TIMEOUT_MS = 3000;
const MAX_RESPONSE_SNIPPET = 1000;

function truncate(value: string | null | undefined, maxLen = MAX_RESPONSE_SNIPPET): string | null {
  if (!value) return null;
  return value.length > maxLen ? `${value.slice(0, maxLen)}...` : value;
}

async function deliverWebhookJob(job: Job<WebhookDeliveryJobData>): Promise<void> {
  const { eventId } = job.data;

  const event = await prisma.webhookEvent.findUnique({
    where: { id: eventId },
    include: { endpoint: true },
  });

  if (!event) {
    console.warn(`[Worker] Event ${eventId} not found, skipping job ${job.id}`);
    return;
  }

  const nextAttemptNumber = event.attemptCount + 1;

  await prisma.webhookEvent.update({
    where: { id: event.id },
    data: {
      status: "PROCESSING",
      attemptCount: nextAttemptNumber,
      nextRetryAt: null,
    },
  });

  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => controller.abort(), DELIVERY_TIMEOUT_MS);
  const startMs = performance.now();

  let httpStatus: number | null = null;
  let responseBody: string | null = null;
  let errorMessage: string | null = null;
  let succeeded = false;

  try {
    const response = await fetch(event.endpoint.targetUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-webhook-signature": event.signature,
        "x-idempotency-key": event.idempotencyKey,
        "x-event-type": event.eventType,
      },
      body: JSON.stringify(event.payload),
      signal: controller.signal,
    });

    httpStatus = response.status;
    responseBody = truncate(await response.text().catch(() => null));

    if (response.ok) {
      succeeded = true;
    } else {
      errorMessage = `HTTP ${response.status}: ${responseBody || response.statusText}`;
    }
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      errorMessage = `Request timed out after ${DELIVERY_TIMEOUT_MS}ms`;
    } else if (err instanceof Error) {
      errorMessage = err.message;
    } else {
      errorMessage = "Unknown delivery error";
    }
  } finally {
    clearTimeout(timeoutHandle);
  }

  const latencyMs = Math.max(1, Math.round(performance.now() - startMs));

  await prisma.deliveryAttempt.create({
    data: {
      eventId: event.id,
      attemptNumber: nextAttemptNumber,
      httpStatus,
      latencyMs,
      responseBody,
      errorMessage,
    },
  });

  if (succeeded) {
    await prisma.webhookEvent.update({
      where: { id: event.id },
      data: {
        status: "DELIVERED",
        nextRetryAt: null,
        lastError: null,
      },
    });
    return;
  }

  const finalError = errorMessage || "Webhook delivery failed";

  if (nextAttemptNumber < event.maxAttempts) {
    const { backoffMode } = await getChaosConfig();
    const delayMs = getBackoffDelayMs(nextAttemptNumber, backoffMode);
    const nextRetryAt = new Date(Date.now() + delayMs);

    await prisma.webhookEvent.update({
      where: { id: event.id },
      data: {
        status: "RETRYING",
        nextRetryAt,
        lastError: finalError,
      },
    });

    throw new Error(finalError);
  }

  await prisma.webhookEvent.update({
    where: { id: event.id },
    data: {
      status: "DEAD_LETTER",
      nextRetryAt: null,
      lastError: finalError,
    },
  });

  await getWebhookDlqQueue().add("dead-letter", {
    eventId: event.id,
    idempotencyKey: event.idempotencyKey,
    eventType: event.eventType,
    lastError: finalError,
    failedAt: new Date().toISOString(),
  });
}

export function startWebhookWorker(): Worker<WebhookDeliveryJobData> {
  const workerConnection = createRedisConnection("bullmq-worker");

  const worker = new Worker<WebhookDeliveryJobData>(
    WEBHOOK_DELIVERY_QUEUE,
    deliverWebhookJob,
    {
      connection: workerConnection,
      drainDelay: 10,
      stalledInterval: 60000,
      concurrency: 5,
      settings: {
        backoffStrategy: async (attemptsMade: number) => {
          const { backoffMode } = await getChaosConfig();
          return getBackoffDelayMs(attemptsMade, backoffMode);
        },
      },
    }
  );

  worker.on("completed", (job) => {
    console.log(`[Worker] Completed delivery job ${job.id} (eventId=${job.data.eventId})`);
  });

  worker.on("failed", (job, err) => {
    console.warn(
      `[Worker] Delivery attempt failed for job ${job?.id} (eventId=${job?.data?.eventId}): ${err.message}`
    );
  });

  worker.on("error", (err) => {
    console.error("[Worker] Worker error:", err.message);
  });

  return worker;
}
