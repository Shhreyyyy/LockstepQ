import { z } from "zod";
import { getSharedRedis } from "./redis";

export const ReceiverModeSchema = z.enum([
  "HEALTHY",
  "FLAKY_500",
  "TIMEOUT",
  "RATE_LIMIT_429",
]);

export const BackoffModeSchema = z.enum(["DEMO", "PROD"]);

export const ChaosConfigSchema = z.object({
  receiverMode: ReceiverModeSchema,
  backoffMode: BackoffModeSchema,
});

export type ReceiverMode = z.infer<typeof ReceiverModeSchema>;
export type BackoffMode = z.infer<typeof BackoffModeSchema>;
export type ChaosConfig = z.infer<typeof ChaosConfigSchema>;

const CHAOS_REDIS_KEY = "lockstepq:chaos:config";

const DEFAULT_CHAOS_CONFIG: ChaosConfig = {
  receiverMode: "HEALTHY",
  backoffMode: "DEMO",
};

let memoryFallback: ChaosConfig = { ...DEFAULT_CHAOS_CONFIG };

export const BACKOFF_DELAYS_MS: Record<BackoffMode, readonly [number, number, number]> = {
  DEMO: [2000, 4000, 8000],
  PROD: [5000, 30000, 120000],
};

export function getBackoffDelayMs(attemptNumber: number, mode: BackoffMode): number {
  const schedule = BACKOFF_DELAYS_MS[mode];
  const idx = Math.max(0, Math.min(attemptNumber - 1, schedule.length - 1));
  return schedule[idx];
}

export async function getChaosConfig(): Promise<ChaosConfig> {
  if (process.env.VITEST) {
    return { ...memoryFallback };
  }

  try {
    const redis = getSharedRedis();
    const raw = await redis.get(CHAOS_REDIS_KEY);
    if (!raw) {
      return { ...memoryFallback };
    }
    const parsed = ChaosConfigSchema.safeParse(JSON.parse(raw));
    if (parsed.success) {
      memoryFallback = parsed.data;
      return parsed.data;
    }
  } catch {
    // Fallback to in-memory config when Redis is unreachable
  }
  return { ...memoryFallback };
}

export async function updateChaosConfig(partial: Partial<ChaosConfig>): Promise<ChaosConfig> {
  const current = await getChaosConfig();
  const next = ChaosConfigSchema.parse({
    receiverMode: partial.receiverMode ?? current.receiverMode,
    backoffMode: partial.backoffMode ?? current.backoffMode,
  });

  memoryFallback = next;

  if (process.env.VITEST) {
    return next;
  }

  try {
    const redis = getSharedRedis();
    await redis.set(CHAOS_REDIS_KEY, JSON.stringify(next));
  } catch {
    // Retain in-memory update if Redis is unavailable
  }

  return next;
}
