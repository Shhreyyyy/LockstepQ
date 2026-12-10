import { Eye, RotateCcw } from "lucide-react";
import { EventsMetrics, EventStatus, WebhookEvent } from "../types/webhook";
import { StatusBadge } from "./StatusBadge";

interface EventsTableProps {
  events: WebhookEvent[];
  metrics: EventsMetrics;
  filter: EventStatus | "ALL";
  onFilterChange: (filter: EventStatus | "ALL") => void;
  onInspect: (event: WebhookEvent) => void;
  onReplay: (eventId: string) => void;
  replayingId: string | null;
}

const FILTER_TABS: Array<{ key: EventStatus | "ALL"; label: string }> = [
  { key: "ALL", label: "All" },
  { key: "DELIVERED", label: "Delivered" },
  { key: "RETRYING", label: "Retrying" },
  { key: "DEAD_LETTER", label: "Dead-Letter" },
];

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 5) return "just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(iso).toLocaleDateString();
}

function getLatestResponseBadge(evt: WebhookEvent): { label: string; classes: string } | null {
  const latestAttempt = evt.attempts[evt.attempts.length - 1];
  if (!latestAttempt) return null;

  if (latestAttempt.httpStatus !== null) {
    const isOk = latestAttempt.httpStatus >= 200 && latestAttempt.httpStatus < 300;
    return {
      label: `HTTP ${latestAttempt.httpStatus}`,
      classes: isOk
        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
        : latestAttempt.httpStatus === 429
          ? "border-orange-500/30 bg-orange-500/10 text-orange-300"
          : "border-rose-500/30 bg-rose-500/10 text-rose-300",
    };
  }

  if (latestAttempt.errorMessage?.toLowerCase().includes("timed out")) {
    return {
      label: "Timeout 3s",
      classes: "border-amber-500/30 bg-amber-500/10 text-amber-300",
    };
  }

  return {
    label: "Net Error",
    classes: "border-rose-500/30 bg-rose-500/10 text-rose-300",
  };
}

export function EventsTable({
  events,
  metrics,
  filter,
  onFilterChange,
  onInspect,
  onReplay,
  replayingId,
}: EventsTableProps) {
  const tabCounts: Record<EventStatus | "ALL", number> = {
    ALL: metrics.total,
    PENDING: metrics.pending,
    PROCESSING: metrics.retrying,
    DELIVERED: metrics.delivered,
    RETRYING: metrics.retrying,
    DEAD_LETTER: metrics.deadLetter,
  };

  return (
    <section className="rounded-xl border border-zinc-800/90 bg-zinc-900/70">
      <div className="flex flex-col gap-3 border-b border-zinc-800/90 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-zinc-100">Live Delivery Stream</h2>
          <p className="text-xs text-zinc-500">
            Auto-polling every 2s via TanStack Query • Showing latest 50 events
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950/80 p-1">
          {FILTER_TABS.map((tab) => {
            const active = filter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => onFilterChange(tab.key)}
                className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                  active
                    ? "bg-zinc-800 text-zinc-100"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {tab.label} ({tabCounts[tab.key]})
              </button>
            );
          })}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-zinc-800/80 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Response</th>
              <th className="px-4 py-3">Event Type</th>
              <th className="px-4 py-3">Idempotency Key</th>
              <th className="px-4 py-3">Attempts</th>
              <th className="px-4 py-3">Latency</th>
              <th className="px-4 py-3">Updated</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/60">
            {events.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-12 text-center text-sm text-zinc-500">
                  No webhook events match this filter yet. Click{" "}
                  <span className="font-medium text-zinc-300">Send Signed Webhook</span> above to fire a live event.
                </td>
              </tr>
            ) : (
              events.map((evt) => {
                const latestAttempt = evt.attempts[evt.attempts.length - 1];
                const responseBadge = getLatestResponseBadge(evt);
                const canReplay =
                  evt.status === "DEAD_LETTER" ||
                  (evt.status === "RETRYING" && Boolean(evt.lastError));

                return (
                  <tr
                    key={evt.id}
                    onClick={() => onInspect(evt)}
                    className="cursor-pointer transition hover:bg-zinc-800/40"
                  >
                    <td className="whitespace-nowrap px-4 py-3">
                      <StatusBadge status={evt.status} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {responseBadge ? (
                        <span
                          className={`inline-flex rounded border px-2 py-0.5 font-mono text-[11px] font-medium ${responseBadge.classes}`}
                        >
                          {responseBadge.label}
                        </span>
                      ) : (
                        <span className="font-mono text-xs text-zinc-500">—</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-medium text-zinc-200">
                      {evt.eventType}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-zinc-400">
                      <span title={evt.idempotencyKey}>
                        {evt.idempotencyKey.length > 22
                          ? `${evt.idempotencyKey.slice(0, 12)}...${evt.idempotencyKey.slice(-6)}`
                          : evt.idempotencyKey}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-zinc-300">
                      {evt.attemptCount} / {evt.maxAttempts}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-zinc-400">
                      {latestAttempt ? `${latestAttempt.latencyMs} ms` : "—"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-zinc-400">
                      {formatRelativeTime(evt.updatedAt)}
                    </td>
                    <td
                      className="whitespace-nowrap px-4 py-3 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onInspect(evt)}
                          className="inline-flex items-center gap-1 rounded-md border border-zinc-700/80 bg-zinc-800/70 px-2.5 py-1 text-xs font-medium text-zinc-200 transition hover:bg-zinc-700"
                        >
                          <Eye className="h-3 w-3" />
                          Inspect
                        </button>
                        <button
                          type="button"
                          disabled={!canReplay || replayingId === evt.id}
                          onClick={() => onReplay(evt.id)}
                          className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                            canReplay
                              ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                              : "cursor-not-allowed border-zinc-800 bg-zinc-900 text-zinc-600"
                          }`}
                        >
                          <RotateCcw
                            className={`h-3 w-3 ${
                              replayingId === evt.id ? "animate-spin" : ""
                            }`}
                          />
                          Replay
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
