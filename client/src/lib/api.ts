import {
  ChaosConfig,
  DuplicateTriggerResponse,
  EventStatus,
  EventsResponse,
  HealthResponse,
  WebhookEvent,
} from "../types/webhook";

export const API_BASE_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:4000"
).replace(/\/$/, "");

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message =
      typeof data?.error === "string"
        ? data.error
        : `Request failed with status ${response.status}`;
    throw new Error(message);
  }

  return data as T;
}

export function fetchHealth(): Promise<HealthResponse> {
  return requestJson<HealthResponse>("/api/health");
}

export function fetchEvents(statusFilter?: EventStatus | "ALL"): Promise<EventsResponse> {
  const query =
    statusFilter && statusFilter !== "ALL" ? `?status=${encodeURIComponent(statusFilter)}` : "";
  return requestJson<EventsResponse>(`/api/events${query}`);
}

export function fetchEventById(id: string): Promise<{ event: WebhookEvent }> {
  return requestJson<{ event: WebhookEvent }>(`/api/events/${encodeURIComponent(id)}`);
}

export function fetchChaosConfig(): Promise<ChaosConfig> {
  return requestJson<ChaosConfig>("/api/chaos");
}

export function updateChaosConfig(config: Partial<ChaosConfig>): Promise<ChaosConfig> {
  return requestJson<ChaosConfig>("/api/chaos", {
    method: "POST",
    body: JSON.stringify(config),
  });
}

export function triggerDemoWebhook(
  mode: "single" | "burst" | "duplicate",
  eventType?: string,
  customTargetUrl?: string
): Promise<DuplicateTriggerResponse | { accepted?: boolean; count?: number }> {
  const trimmedUrl = customTargetUrl?.trim();
  return requestJson("/api/demo/trigger", {
    method: "POST",
    body: JSON.stringify({
      mode,
      eventType,
      ...(trimmedUrl ? { customTargetUrl: trimmedUrl } : {}),
    }),
  });
}

export function replayEvent(id: string): Promise<{ replayed: boolean; event: WebhookEvent }> {
  return requestJson(`/api/events/${encodeURIComponent(id)}/replay`, {
    method: "POST",
  });
}
