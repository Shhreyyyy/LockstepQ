import { Queue } from "bullmq";
import Redis from "ioredis";
import { createRedisConnection } from "../lib/redis";

export const WEBHOOK_DELIVERY_QUEUE = "webhook-delivery";
export const WEBHOOK_DLQ_QUEUE = "webhook-dlq";

export interface WebhookDeliveryJobData {
  eventId: string;
}

export interface WebhookDlqJobData {
  eventId: string;
  idempotencyKey: string;
  eventType: string;
  lastError: string;
  failedAt: string;
}

let queueConnection: Redis | null = null;
let deliveryQueue: Queue<WebhookDeliveryJobData> | null = null;
let dlqQueue: Queue<WebhookDlqJobData> | null = null;

function getQueueConnection(): Redis {
  if (!queueConnection) {
    queueConnection = createRedisConnection("bullmq-queue");
  }
  return queueConnection;
}

export function getWebhookDeliveryQueue(): Queue<WebhookDeliveryJobData> {
  if (!deliveryQueue) {
    deliveryQueue = new Queue<WebhookDeliveryJobData>(WEBHOOK_DELIVERY_QUEUE, {
      connection: getQueueConnection(),
      defaultJobOptions: {
        removeOnComplete: 100,
        removeOnFail: 100,
      },
    });
  }
  return deliveryQueue;
}

export function getWebhookDlqQueue(): Queue<WebhookDlqJobData> {
  if (!dlqQueue) {
    dlqQueue = new Queue<WebhookDlqJobData>(WEBHOOK_DLQ_QUEUE, {
      connection: getQueueConnection(),
      defaultJobOptions: {
        removeOnComplete: 200,
        removeOnFail: 200,
      },
    });
  }
  return dlqQueue;
}

export async function enqueueWebhookDelivery(eventId: string, maxAttempts = 3): Promise<void> {
  await getWebhookDeliveryQueue().add(
    "deliver-webhook",
    { eventId },
    {
      attempts: maxAttempts,
      backoff: {
        type: "custom",
      },
      jobId: `${eventId}-${Date.now()}`,
    }
  );
}

export async function closeQueues(): Promise<void> {
  await Promise.all([
    deliveryQueue?.close().catch(() => undefined),
    dlqQueue?.close().catch(() => undefined),
  ]);
  deliveryQueue = null;
  dlqQueue = null;
  if (queueConnection) {
    await queueConnection.quit().catch(() => queueConnection?.disconnect());
    queueConnection = null;
  }
}
