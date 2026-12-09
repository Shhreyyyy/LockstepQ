import { describe, expect, it } from "vitest";
import { signPayload, verifySignature } from "../lib/hmac";

describe("HMAC-SHA256 signature verification", () => {
  const secret = "whsec_test_secret_123";
  const payload = JSON.stringify({
    eventType: "payment.succeeded",
    payload: { amount: 1999, currency: "usd" },
  });
  const rawBody = Buffer.from(payload, "utf8");

  it("passes when signature matches exact raw bytes and secret", () => {
    const signature = signPayload(rawBody, secret);
    expect(signature.startsWith("sha256=")).toBe(true);
    expect(verifySignature(rawBody, signature, secret)).toBe(true);
  });

  it("fails when payload is tampered with", () => {
    const signature = signPayload(rawBody, secret);
    const tamperedBody = Buffer.from(
      JSON.stringify({
        eventType: "payment.succeeded",
        payload: { amount: 999999, currency: "usd" },
      }),
      "utf8"
    );

    expect(verifySignature(tamperedBody, signature, secret)).toBe(false);
  });

  it("fails when verified with the wrong secret", () => {
    const signature = signPayload(rawBody, secret);
    expect(verifySignature(rawBody, signature, "whsec_wrong_secret")).toBe(false);
  });

  it("fails when signature header is missing or malformed", () => {
    expect(verifySignature(rawBody, undefined, secret)).toBe(false);
    expect(verifySignature(rawBody, "md5=1234", secret)).toBe(false);
    expect(verifySignature(rawBody, "sha256=not_hex", secret)).toBe(false);
  });
});
