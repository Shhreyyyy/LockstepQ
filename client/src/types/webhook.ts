export type EventStatus =
  | "PENDING"
  | "PROCESSING"
  | "DELIVERED"
  | "RETRYING"
  | "DEAD_LETTER";

export type ReceiverMode = "HEALTHY" | "FLAKY_500" | "TIMEOUT" | "RATE_LIMIT_429";
export type BackoffMode = "DEMO" | "PROD";

export interface DeliveryAttempt {
  id: string;
  eventId: string;
  attemptNumber: number;
  httpStatus: number | null;
  latencyMs: number;
  responseBody: string | null;
  errorMessage: string | null;
  createdAt: string;
}

export interface WebhookEndpointSummary {
  id: string;
  name: string;
  targetUrl: string;
}

export interface WebhookEvent {
  id: string;
  endpointId: string;
  endpoint?: WebhookEndpointSummary;
  idempotencyKey: string;
  eventType: string;
  payload: Record<string, unknown>;
  signature: string;
  status: EventStatus;
  attemptCount: number;
  maxAttempts: number;
  nextRetryAt: string | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
  attempts: DeliveryAttempt[];
}

export interface EventsMetrics {
  total: number;
  pending: number;
  delivered: number;
  retrying: number;
  deadLetter: number;
  successRate: number;
  avgLatencyMs: number;
}

export interface EventsResponse {
  events: WebhookEvent[];
  metrics: EventsMetrics;
}

export interface ChaosConfig {
  receiverMode: ReceiverMode;
  backoffMode: BackoffMode;
}

export interface HealthResponse {
  status: "ok" | "degraded";
  database: "connected" | "disconnected";
  redis: "connected" | "disconnected";
  uptime: number;
}

export interface DuplicateTriggerResponse {
  mode: "duplicate";
  idempotencyKey: string;
  first: {
    status: number;
    accepted?: boolean;
    event?: WebhookEvent;
  };
  second: {
    status: number;
    error?: string;
    deduplicated?: boolean;
    existingEventId?: string;
  };
}
