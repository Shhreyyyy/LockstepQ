import Redis, { RedisOptions } from "ioredis";
import { env } from "./env";

export function buildRedisOptions(url: string = env.redisUrl): RedisOptions {
  const isTls = url.startsWith("rediss://");

  return {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    ...(isTls ? { tls: {} } : {}),
  };
}

export function createRedisConnection(label = "default"): Redis {
  const client = new Redis(env.redisUrl, buildRedisOptions(env.redisUrl));

  client.on("error", (err) => {
    console.error(`[Redis:${label}] connection error:`, err.message);
  });

  return client;
}

let sharedRedis: Redis | null = null;

export function getSharedRedis(): Redis {
  if (!sharedRedis) {
    sharedRedis = createRedisConnection("shared");
  }
  return sharedRedis;
}

export async function checkRedisHealth(): Promise<boolean> {
  try {
    const client = getSharedRedis();
    const res = await client.ping();
    return res === "PONG";
  } catch {
    return false;
  }
}

export async function closeSharedRedis(): Promise<void> {
  if (sharedRedis) {
    await sharedRedis.quit().catch(() => sharedRedis?.disconnect());
    sharedRedis = null;
  }
}
