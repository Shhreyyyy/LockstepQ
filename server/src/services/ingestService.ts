import { Prisma, WebhookEndpoint, WebhookEvent } from "@prisma/client";
import { z } from "zod";
import { verifySignature } from "../lib/hmac";
import { prisma } from "../lib/prisma";
import { DEFAULT_ENDPOINT_NAME, ensureDefaultEndpoint } from "../lib/seed";
import { enqueueWebhookDelivery } from "../queues/webhookQueue";

export const IngestBodySchema = z.object({
  eventType: z.string().min(1).max(120),
  payload: z.record(z.unknown()),
  endpointId: z.string().min(1).optional(),
});

export type IngestBody = z.infer<typeof IngestBodySchema>;

export interface IngestInput {
  rawBody: Buffer;
  parsedBody: unknown;
  signatureHeader?: string;
  idempotencyKey?: string;
}

export type IngestResult =
  | {
      status: 202;
      body: {
        accepted: true;
        event: WebhookEvent;
      };
    }
  | {
      status: 400 | 401 | 404;
      body: {
        error: string;
        details?: unknown;
      };
    }
  | {
      status: 409;
      body: {
        error: "Duplicate idempotency key";
        deduplicated: true;
        existingEventId: string;
      };
    };

export interface IngestDeps {
  findEndpointById: (id: string) => Promise<WebhookEndpoint | null>;
  getDefaultEndpoint: () => Promise<WebhookEndpoint>;
  findEventByIdempotencyKey: (key: string) => Promise<WebhookEvent | null>;
  createEvent: (data: Prisma.WebhookEventUncheckedCreateInput) => Promise<WebhookEvent>;
  enqueueDelivery: (eventId: string, maxAttempts: number) => Promise<void>;
}

const defaultDeps: IngestDeps = {
  findEndpointById: (id) => prisma.webhookEndpoint.findUnique({ where: { id } }),
  getDefaultEndpoint: async () => {
    const existing = await prisma.webhookEndpoint.findUnique({
      where: { name: DEFAULT_ENDPOINT_NAME },
    });
    return existing ?? ensureDefaultEndpoint();
  },
  findEventByIdempotencyKey: (key) =>
    prisma.webhookEvent.findUnique({ where: { idempotencyKey: key } }),
  createEvent: (data) => prisma.webhookEvent.create({ data }),
  enqueueDelivery: enqueueWebhookDelivery,
};

export async function processWebhookIngest(
  input: IngestInput,
  deps: IngestDeps = defaultDeps
): Promise<IngestResult> {
  if (!input.signatureHeader) {
    return {
      status: 401,
      body: { error: "Missing x-webhook-signature header" },
    };
  }

  if (!input.idempotencyKey || input.idempotencyKey.trim().length === 0) {
    return {
      status: 400,
      body: { error: "Missing x-idempotency-key header" },
    };
  }

  const idempotencyKey = input.idempotencyKey.trim();

  const parsed = IngestBodySchema.safeParse(input.parsedBody);
  if (!parsed.success) {
    return {
      status: 400,
      body: {
        error: "Invalid request payload",
        details: parsed.error.flatten(),
      },
    };
  }

  const { eventType, payload, endpointId } = parsed.data;

  const endpoint = endpointId
    ? await deps.findEndpointById(endpointId)
    : await deps.getDefaultEndpoint();

  if (!endpoint || !endpoint.isActive) {
    return {
      status: 404,
      body: { error: "Webhook endpoint not found or inactive" },
    };
  }

  const isValidSignature = verifySignature(
    input.rawBody,
    input.signatureHeader,
    endpoint.signingSecret
  );

  if (!isValidSignature) {
    return {
      status: 401,
      body: { error: "Invalid webhook signature" },
    };
  }

  const existing = await deps.findEventByIdempotencyKey(idempotencyKey);
  if (existing) {
    return {
      status: 409,
      body: {
        error: "Duplicate idempotency key",
        deduplicated: true,
        existingEventId: existing.id,
      },
    };
  }

  try {
    const event = await deps.createEvent({
      endpointId: endpoint.id,
      idempotencyKey,
      eventType,
      payload: payload as Prisma.InputJsonValue,
      signature: input.signatureHeader,
      status: "PENDING",
      attemptCount: 0,
      maxAttempts: 3,
    });

    await deps.enqueueDelivery(event.id, event.maxAttempts);

    return {
      status: 202,
      body: {
        accepted: true,
        event,
      },
    };
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      const duplicate = await deps.findEventByIdempotencyKey(idempotencyKey);
      if (duplicate) {
        return {
          status: 409,
          body: {
            error: "Duplicate idempotency key",
            deduplicated: true,
            existingEventId: duplicate.id,
          },
        };
      }
    }
    throw err;
  }
}
