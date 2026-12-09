import { WebhookEndpoint, WebhookEvent } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { signPayload } from "../lib/hmac";
import { IngestDeps, processWebhookIngest } from "../services/ingestService";

function createInMemoryIngestDeps() {
  const endpoint: WebhookEndpoint = {
    id: "ep_demo_1",
    name: "Demo Chaos Receiver",
    targetUrl: "http://127.0.0.1:4000/api/mock-receiver",
    signingSecret: "whsec_test_idempotency",
    isActive: true,
    createdAt: new Date(),
  };

  const eventsByKey = new Map<string, WebhookEvent>();
  const enqueuedIds: string[] = [];

  const deps: IngestDeps = {
    findEndpointById: async (id) => (id === endpoint.id ? endpoint : null),
    getDefaultEndpoint: async () => endpoint,
    findEventByIdempotencyKey: async (key) => eventsByKey.get(key) ?? null,
    createEvent: async (data) => {
      const event: WebhookEvent = {
        id: `evt_${eventsByKey.size + 1}`,
        endpointId: data.endpointId,
        idempotencyKey: data.idempotencyKey,
        eventType: data.eventType,
        payload: data.payload as WebhookEvent["payload"],
        signature: data.signature,
        status: "PENDING",
        attemptCount: 0,
        maxAttempts: data.maxAttempts ?? 3,
        nextRetryAt: null,
        lastError: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      eventsByKey.set(data.idempotencyKey, event);
      return event;
    },
    enqueueDelivery: async (eventId) => {
      enqueuedIds.push(eventId);
    },
  };

  return { endpoint, deps, enqueuedIds };
}

describe("Idempotency deduplication logic", () => {
  it("accepts the first event (202) and blocks duplicate idempotency keys (409)", async () => {
    const { endpoint, deps, enqueuedIds } = createInMemoryIngestDeps();
    const parsedBody = {
      eventType: "payment.succeeded",
      payload: { paymentId: "pi_123", amount: 5000 },
    };
    const rawBody = Buffer.from(JSON.stringify(parsedBody), "utf8");
    const signatureHeader = signPayload(rawBody, endpoint.signingSecret);
    const idempotencyKey = "idem_unique_key_001";

    const first = await processWebhookIngest(
      {
        rawBody,
        parsedBody,
        signatureHeader,
        idempotencyKey,
      },
      deps
    );

    expect(first.status).toBe(202);
    if (first.status !== 202) throw new Error("Expected 202");
    expect(first.body.accepted).toBe(true);
    expect(enqueuedIds).toEqual([first.body.event.id]);

    const second = await processWebhookIngest(
      {
        rawBody,
        parsedBody,
        signatureHeader,
        idempotencyKey,
      },
      deps
    );

    expect(second.status).toBe(409);
    if (second.status !== 409) throw new Error("Expected 409");
    expect(second.body.deduplicated).toBe(true);
    expect(second.body.existingEventId).toBe(first.body.event.id);
    expect(enqueuedIds).toHaveLength(1);
  });

  it("rejects requests with invalid HMAC signatures before deduplication", async () => {
    const { deps, enqueuedIds } = createInMemoryIngestDeps();
    const parsedBody = {
      eventType: "order.dispatched",
      payload: { orderId: "ord_789" },
    };
    const rawBody = Buffer.from(JSON.stringify(parsedBody), "utf8");

    const result = await processWebhookIngest(
      {
        rawBody,
        parsedBody,
        signatureHeader: "sha256=" + "0".repeat(64),
        idempotencyKey: "idem_bad_sig",
      },
      deps
    );

    expect(result.status).toBe(401);
    expect(enqueuedIds).toHaveLength(0);
  });
});
