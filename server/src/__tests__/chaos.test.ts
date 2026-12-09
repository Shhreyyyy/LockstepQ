import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { updateChaosConfig } from "../lib/chaos";

describe("Mock receiver chaos modes", () => {
  const app = createApp();

  beforeEach(async () => {
    await updateChaosConfig({ receiverMode: "HEALTHY", backoffMode: "DEMO" });
  });

  it("returns 200 OK when receiverMode is HEALTHY", async () => {
    await request(app)
      .post("/api/chaos")
      .send({ receiverMode: "HEALTHY" })
      .expect(200);

    const res = await request(app)
      .post("/api/mock-receiver")
      .set("x-event-type", "payment.succeeded")
      .set("x-idempotency-key", "idem_test_healthy")
      .send({ test: true });

    expect(res.status).toBe(200);
    expect(res.body.received).toBe(true);
  });

  it("returns 500 Internal Server Error when receiverMode is FLAKY_500", async () => {
    await request(app)
      .post("/api/chaos")
      .send({ receiverMode: "FLAKY_500" })
      .expect(200);

    const res = await request(app)
      .post("/api/mock-receiver")
      .send({ test: true });

    expect(res.status).toBe(500);
    expect(res.body.mode).toBe("FLAKY_500");
  });

  it("returns 429 Too Many Requests when receiverMode is RATE_LIMIT_429", async () => {
    await request(app)
      .post("/api/chaos")
      .send({ receiverMode: "RATE_LIMIT_429" })
      .expect(200);

    const res = await request(app)
      .post("/api/mock-receiver")
      .send({ test: true });

    expect(res.status).toBe(429);
    expect(res.body.mode).toBe("RATE_LIMIT_429");
  });
});
