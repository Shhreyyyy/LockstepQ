import { WebhookEndpoint } from "@prisma/client";
import { env } from "./env";
import { prisma } from "./prisma";

export const DEFAULT_ENDPOINT_NAME = "Demo Chaos Receiver";

export async function ensureDefaultEndpoint(): Promise<WebhookEndpoint> {
  const targetUrl = `${env.internalApiUrl}/api/mock-receiver`;

  return prisma.webhookEndpoint.upsert({
    where: { name: DEFAULT_ENDPOINT_NAME },
    update: {
      targetUrl,
      signingSecret: env.defaultSigningSecret,
      isActive: true,
    },
    create: {
      name: DEFAULT_ENDPOINT_NAME,
      targetUrl,
      signingSecret: env.defaultSigningSecret,
      isActive: true,
    },
  });
}
