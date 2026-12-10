import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../app";
import { validateCustomTargetUrl } from "../lib/ssrf";

describe("SSRF custom target URL validator", () => {
  it("allows valid external HTTPS URLs like https://webhook.site/test", () => {
    const result = validateCustomTargetUrl("https://webhook.site/test");
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.normalizedUrl).toBe("https://webhook.site/test");
    }
  });

  it("blocks http://127.0.0.1:4000 and other loopback/local targets", () => {
    const blockedUrls = [
      "http://127.0.0.1:4000",
      "https://127.0.0.1:4000/hook",
      "https://localhost:4000/hook",
      "https://printer.local/hook",
    ];

    for (const url of blockedUrls) {
      const result = validateCustomTargetUrl(url);
      expect(result.valid).toBe(false);
    }
  });

  it("blocks cloud metadata and private IPv4/IPv6 ranges", () => {
    const blockedUrls = [
      "http://169.254.169.254/latest/meta-data",
      "https://169.254.169.254/latest/meta-data",
      "https://10.0.0.1/internal",
      "https://172.16.0.1/internal",
      "https://192.168.1.1/internal",
      "https://[::1]/hook",
      "https://[fe80::1]/hook",
      "https://[fc00::1]/hook",
      "https://[fd00::1]/hook",
    ];

    for (const url of blockedUrls) {
      const result = validateCustomTargetUrl(url);
      expect(result.valid).toBe(false);
    }
  });

  it("returns 400 Bad Request from POST /api/demo/trigger for blocked customTargetUrl", async () => {
    const app = createApp();
    const res = await request(app)
      .post("/api/demo/trigger")
      .send({
        mode: "single",
        customTargetUrl: "http://169.254.169.254/latest/meta-data",
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/https/i);
  });
});
