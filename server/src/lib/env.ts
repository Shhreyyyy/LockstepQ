import dotenv from "dotenv";

dotenv.config();

const port = Number(process.env.PORT || 4000);

export const env = {
  port,
  nodeEnv: process.env.NODE_ENV || "development",
  databaseUrl: process.env.DATABASE_URL || "",
  redisUrl: process.env.REDIS_URL || "redis://127.0.0.1:6379",
  internalApiUrl: (process.env.INTERNAL_API_URL || `http://127.0.0.1:${port}`).replace(/\/$/, ""),
  defaultSigningSecret: process.env.DEFAULT_SIGNING_SECRET || "whsec_lockstepq_demo_2026",
  runEmbeddedWorker: process.env.RUN_EMBEDDED_WORKER === "true",
  corsOrigin: process.env.CORS_ORIGIN || "*",
};
