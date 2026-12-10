import crypto from "crypto";
import { EventStatus } from "@prisma/client";
import cors from "cors";
import express, { Request, Response } from "express";
import helmet from "helmet";
import { z } from "zod";
import {
  BackoffModeSchema,
  getChaosConfig,
  ReceiverModeSchema,
  updateChaosConfig,
} from "./lib/chaos";
import { env } from "./lib/env";
import { signPayload } from "./lib/hmac";
import { prisma } from "./lib/prisma";
import { checkRedisHealth } from "./lib/redis";
import { DEFAULT_ENDPOINT_NAME, ensureDefaultEndpoint } from "./lib/seed";
import { validateCustomTargetUrl } from "./lib/ssrf";
import { enqueueWebhookDelivery } from "./queues/webhookQueue";
import { buildDemoWebhookPayload } from "./services/demoPayloads";
import { processWebhookIngest } from "./services/ingestService";

type RawBodyRequest = Request & { rawBody?: Buffer };

function buildCorsOptions(): cors.CorsOptions {
  if (!env.corsOrigin || env.corsOrigin.trim() === "*") {
    return { origin: "*" };
  }
  const allowedOrigins = env.corsOrigin
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  return {
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`Origin ${origin} not allowed by CORS`));
      }
    },
  };
}

const DemoTriggerSchema = z.object({
  mode: z.enum(["single", "burst", "duplicate"]),
  eventType: z.string().optional(),
  customTargetUrl: z.string().trim().optional(),
});

const ChaosUpdateSchema = z
  .object({
    receiverMode: ReceiverModeSchema.optional(),
    backoffMode: BackoffModeSchema.optional(),
  })
  .refine(
    (data) => data.receiverMode !== undefined || data.backoffMode !== undefined,
    { message: "At least one of receiverMode or backoffMode must be provided" }
  );

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(cors(buildCorsOptions()));
  app.use(
    express.json({
      limit: "1mb",
      verify: (req, _res, buf) => {
        (req as RawBodyRequest).rawBody = buf;
      },
    })
  );

  app.get("/api/health", async (_req: Request, res: Response) => {
    let dbConnected = false;
    try {
      await prisma.$queryRaw`SELECT 1`;
      dbConnected = true;
    } catch {
      dbConnected = false;
    }

    const redisConnected = await checkRedisHealth();
    const healthy = dbConnected && redisConnected;

    res.status(healthy ? 200 : 503).json({
      status: healthy ? "ok" : "degraded",
      database: dbConnected ? "connected" : "disconnected",
      redis: redisConnected ? "connected" : "disconnected",
      uptime: Math.round(process.uptime()),
    });
  });

  app.post("/api/webhooks/ingest", async (req: RawBodyRequest, res: Response) => {
    try {
      const rawBody = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}), "utf8");
      const result = await processWebhookIngest({
        rawBody,
        parsedBody: req.body,
        signatureHeader: req.header("x-webhook-signature"),
        idempotencyKey: req.header("x-idempotency-key"),
      });

      res.status(result.status).json(result.body);
    } catch (err) {
      console.error("[API] Error in /api/webhooks/ingest:", err);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  app.post("/api/demo/trigger", async (req: Request, res: Response) => {
    try {
      const parsed = DemoTriggerSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: "Invalid demo trigger request",
          details: parsed.error.flatten(),
        });
        return;
      }

      const requestedCustomUrl = parsed.data.customTargetUrl;
      let endpoint;

      if (requestedCustomUrl && requestedCustomUrl.length > 0) {
        const validation = validateCustomTargetUrl(requestedCustomUrl);
        if (!validation.valid) {
          res.status(400).json({ error: validation.error });
          return;
        }

        const customEndpointName = `Custom: ${validation.normalizedUrl}`;
        endpoint = await prisma.webhookEndpoint.upsert({
          where: { name: customEndpointName },
          update: {
            targetUrl: validation.normalizedUrl,
            signingSecret: env.defaultSigningSecret,
            isActive: true,
          },
          create: {
            name: customEndpointName,
            targetUrl: validation.normalizedUrl,
            signingSecret: env.defaultSigningSecret,
            isActive: true,
          },
        });
      } else {
        const existingEndpoint = await prisma.webhookEndpoint.findUnique({
          where: { name: DEFAULT_ENDPOINT_NAME },
        });
        endpoint = existingEndpoint ?? (await ensureDefaultEndpoint());
      }

      const triggerOne = async (customKey?: string) => {
        const { eventType, payload } = buildDemoWebhookPayload(parsed.data.eventType);
        const bodyObj = {
          eventType,
          payload,
          endpointId: endpoint.id,
        };
        const rawBody = Buffer.from(JSON.stringify(bodyObj), "utf8");
        const signature = signPayload(rawBody, endpoint.signingSecret);
        const idempotencyKey = customKey ?? `idem_${crypto.randomBytes(12).toString("hex")}`;

        return processWebhookIngest({
          rawBody,
          parsedBody: bodyObj,
          signatureHeader: signature,
          idempotencyKey,
        });
      };

      if (parsed.data.mode === "single") {
        const result = await triggerOne();
        res.status(result.status).json(result.body);
        return;
      }

      if (parsed.data.mode === "burst") {
        const results = await Promise.all(
          Array.from({ length: 5 }, () => triggerOne())
        );
        res.status(202).json({
          mode: "burst",
          count: results.length,
          results: results.map((r) => ({ status: r.status, ...r.body })),
        });
        return;
      }

      // Duplicate mode: invoke ingestion twice with the exact same idempotencyKey
      const sharedKey = `idem_dup_${crypto.randomBytes(8).toString("hex")}`;
      const first = await triggerOne(sharedKey);
      const second = await triggerOne(sharedKey);

      res.status(200).json({
        mode: "duplicate",
        idempotencyKey: sharedKey,
        first: { status: first.status, ...first.body },
        second: { status: second.status, ...second.body },
      });
    } catch (err) {
      console.error("[API] Error in /api/demo/trigger:", err);
      res.status(500).json({ error: "Failed to trigger demo webhook" });
    }
  });

  app.get("/api/events", async (req: Request, res: Response) => {
    try {
      const statusParam = typeof req.query.status === "string" ? req.query.status.toUpperCase() : undefined;
      const validStatuses = Object.values(EventStatus);

      const where =
        statusParam === "RETRYING"
          ? { status: { in: [EventStatus.RETRYING, EventStatus.PROCESSING] } }
          : statusParam && validStatuses.includes(statusParam as EventStatus)
            ? { status: statusParam as EventStatus }
            : undefined;

      const [events, statusCounts, avgLatencyAgg] = await Promise.all([
        prisma.webhookEvent.findMany({
          where,
          orderBy: { createdAt: "desc" },
          take: 50,
          include: {
            attempts: {
              orderBy: { attemptNumber: "asc" },
            },
            endpoint: {
              select: {
                id: true,
                name: true,
                targetUrl: true,
              },
            },
          },
        }),
        prisma.webhookEvent.groupBy({
          by: ["status"],
          _count: { _all: true },
        }),
        prisma.deliveryAttempt.aggregate({
          _avg: { latencyMs: true },
        }),
      ]);

      const countsByStatus: Record<string, number> = {};
      let total = 0;
      for (const row of statusCounts) {
        countsByStatus[row.status] = row._count._all;
        total += row._count._all;
      }

      const delivered = countsByStatus.DELIVERED ?? 0;
      const retrying = (countsByStatus.RETRYING ?? 0) + (countsByStatus.PROCESSING ?? 0);
      const deadLetter = countsByStatus.DEAD_LETTER ?? 0;
      const pending = countsByStatus.PENDING ?? 0;

      const completed = delivered + deadLetter;
      const successRate =
        completed > 0
          ? Number(((delivered / completed) * 100).toFixed(1))
          : total > 0
            ? Number(((delivered / total) * 100).toFixed(1))
            : 100;

      const avgLatencyMs = Math.round(avgLatencyAgg._avg.latencyMs ?? 0);

      res.json({
        events,
        metrics: {
          total,
          pending,
          delivered,
          retrying,
          deadLetter,
          successRate,
          avgLatencyMs,
        },
      });
    } catch (err) {
      console.error("[API] Error in GET /api/events:", err);
      res.status(500).json({ error: "Failed to load events" });
    }
  });

  app.get("/api/events/:id", async (req: Request, res: Response) => {
    try {
      const event = await prisma.webhookEvent.findUnique({
        where: { id: req.params.id },
        include: {
          attempts: {
            orderBy: { attemptNumber: "asc" },
          },
          endpoint: {
            select: {
              id: true,
              name: true,
              targetUrl: true,
            },
          },
        },
      });

      if (!event) {
        res.status(404).json({ error: "Event not found" });
        return;
      }

      res.json({ event });
    } catch (err) {
      console.error("[API] Error in GET /api/events/:id:", err);
      res.status(500).json({ error: "Failed to load event" });
    }
  });

  app.post("/api/events/:id/replay", async (req: Request, res: Response) => {
    try {
      const existing = await prisma.webhookEvent.findUnique({
        where: { id: req.params.id },
      });

      if (!existing) {
        res.status(404).json({ error: "Event not found" });
        return;
      }

      const updated = await prisma.webhookEvent.update({
        where: { id: existing.id },
        data: {
          status: "PENDING",
          attemptCount: 0,
          nextRetryAt: null,
          lastError: null,
        },
      });

      await enqueueWebhookDelivery(updated.id, updated.maxAttempts);

      res.status(202).json({
        replayed: true,
        event: updated,
      });
    } catch (err) {
      console.error("[API] Error in POST /api/events/:id/replay:", err);
      res.status(500).json({ error: "Failed to replay event" });
    }
  });

  app.get("/api/chaos", async (_req: Request, res: Response) => {
    const config = await getChaosConfig();
    res.json(config);
  });

  app.post("/api/chaos", async (req: Request, res: Response) => {
    const parsed = ChaosUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "Invalid chaos configuration",
        details: parsed.error.flatten(),
      });
      return;
    }

    const updated = await updateChaosConfig(parsed.data);
    res.json(updated);
  });

  app.post("/api/mock-receiver", async (req: Request, res: Response) => {
    const { receiverMode } = await getChaosConfig();

    switch (receiverMode) {
      case "FLAKY_500":
        res.status(500).json({
          error: "Simulated upstream database failure",
          mode: receiverMode,
        });
        return;

      case "TIMEOUT":
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 5000);
          req.on("close", () => {
            clearTimeout(timer);
            resolve();
          });
        });
        if (!res.headersSent && !req.destroyed) {
          res.status(200).json({ received: true, delayedMs: 5000 });
        }
        return;

      case "RATE_LIMIT_429":
        res.status(429).json({
          error: "Simulated rate limit exceeded",
          retryAfterSec: 5,
          mode: receiverMode,
        });
        return;

      case "HEALTHY":
      default: {
        const jitterMs = 25 + Math.floor(Math.random() * 56);
        await sleep(jitterMs);
        res.status(200).json({
          received: true,
          eventType: req.header("x-event-type") || "unknown",
          idempotencyKey: req.header("x-idempotency-key") || null,
          processedInMs: jitterMs,
        });
      }
    }
  });

  return app;
}
