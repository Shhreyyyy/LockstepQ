import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  BookOpen,
  CopyCheck,
  Globe,
  Loader2,
  Send,
  Server,
  Sparkles,
  Webhook,
  Zap,
} from "lucide-react";
import { useEffect, useState } from "react";
import { ArchitectureModal } from "./components/ArchitectureModal";
import { ChaosControlPanel } from "./components/ChaosControlPanel";
import { EventDrawer } from "./components/EventDrawer";
import { EventsTable } from "./components/EventsTable";
import { KpiCards } from "./components/KpiCards";
import {
  fetchChaosConfig,
  fetchEvents,
  fetchHealth,
  replayEvent,
  triggerDemoWebhook,
  updateChaosConfig,
} from "./lib/api";
import {
  ChaosConfig,
  DuplicateTriggerResponse,
  EventStatus,
  WebhookEvent,
} from "./types/webhook";

interface ToastMessage {
  id: number;
  title: string;
  description: string;
  tone: "success" | "info" | "error";
}

export function App() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<EventStatus | "ALL">("ALL");
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [archModalOpen, setArchModalOpen] = useState(false);
  const [destinationMode, setDestinationMode] = useState<"builtin" | "custom">("builtin");
  const [customTargetUrl, setCustomTargetUrl] = useState("");
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [slowColdStart, setSlowColdStart] = useState(false);

  const showToast = (
    title: string,
    description: string,
    tone: ToastMessage["tone"] = "success"
  ) => {
    const id = Date.now();
    setToast({ id, title, description, tone });
    setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current));
    }, 5000);
  };

  const healthQuery = useQuery({
    queryKey: ["health"],
    queryFn: fetchHealth,
    refetchInterval: 10000,
    retry: 3,
  });

  const eventsQuery = useQuery({
    queryKey: ["events", statusFilter],
    queryFn: () => fetchEvents(statusFilter),
    refetchInterval: 2000,
    retry: 2,
  });

  const chaosQuery = useQuery({
    queryKey: ["chaos"],
    queryFn: fetchChaosConfig,
    refetchInterval: 5000,
  });

  const isConnected = healthQuery.isSuccess && eventsQuery.isSuccess;

  useEffect(() => {
    if (isConnected) {
      setSlowColdStart(false);
      return;
    }

    if (healthQuery.isError || eventsQuery.isError) {
      setSlowColdStart(true);
      return;
    }

    const timer = setTimeout(() => {
      if (!isConnected) {
        setSlowColdStart(true);
      }
    }, 2500);

    return () => clearTimeout(timer);
  }, [isConnected, healthQuery.isError, eventsQuery.isError]);

  const handleTrigger = (mode: "single" | "burst" | "duplicate") => {
    if (destinationMode === "custom" && !customTargetUrl.trim()) {
      showToast(
        "Missing Custom Target URL",
        "Enter an https:// URL (such as https://webhook.site/...) before sending.",
        "error"
      );
      return;
    }
    triggerMutation.mutate(mode);
  };

  const triggerMutation = useMutation({
    mutationFn: (mode: "single" | "burst" | "duplicate") =>
      triggerDemoWebhook(
        mode,
        undefined,
        destinationMode === "custom" ? customTargetUrl : undefined
      ),
    onSuccess: (data, mode) => {
      void queryClient.invalidateQueries({ queryKey: ["events"] });

      if (mode === "duplicate") {
        const dup = data as DuplicateTriggerResponse;
        showToast(
          "Idempotency Verified",
          `Event #1 Accepted (${dup.first.status}) • Event #2 Blocked (${dup.second.status} Duplicate) for key ${dup.idempotencyKey}`,
          "info"
        );
      } else if (mode === "burst") {
        showToast(
          "Burst Enqueued (5x)",
          "5 signed webhook events ingested and dispatched to BullMQ.",
          "success"
        );
      } else {
        showToast(
          "Signed Webhook Sent (202)",
          "HMAC-SHA256 verified and queued for async delivery.",
          "success"
        );
      }
    },
    onError: (err) => {
      showToast(
        "Trigger Failed",
        err instanceof Error ? err.message : "Could not send webhook",
        "error"
      );
    },
  });

  const chaosMutation = useMutation({
    mutationFn: (partial: Partial<ChaosConfig>) => updateChaosConfig(partial),
    onMutate: async (partial) => {
      await queryClient.cancelQueries({ queryKey: ["chaos"] });
      const previous = queryClient.getQueryData<ChaosConfig>(["chaos"]);
      queryClient.setQueryData<ChaosConfig>(["chaos"], (old) => ({
        receiverMode: partial.receiverMode ?? old?.receiverMode ?? "HEALTHY",
        backoffMode: partial.backoffMode ?? old?.backoffMode ?? "DEMO",
      }));
      return { previous };
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(["chaos"], updated);
      showToast(
        "Chaos Policy Updated",
        `Receiver: ${updated.receiverMode} • Backoff: ${updated.backoffMode}`,
        "info"
      );
    },
    onError: (err, _partial, context) => {
      if (context?.previous) {
        queryClient.setQueryData(["chaos"], context.previous);
      }
      showToast(
        "Update Failed",
        err instanceof Error ? err.message : "Failed to update chaos policy",
        "error"
      );
    },
  });

  const replayMutation = useMutation({
    mutationFn: (eventId: string) => replayEvent(eventId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["events"] });
      showToast(
        "Job Replayed (202)",
        "Event reset to PENDING and re-enqueued in webhook-delivery.",
        "success"
      );
    },
    onError: (err) => {
      showToast(
        "Replay Failed",
        err instanceof Error ? err.message : "Failed to replay event",
        "error"
      );
    },
  });

  const events = eventsQuery.data?.events ?? [];
  const metrics = eventsQuery.data?.metrics ?? {
    total: 0,
    pending: 0,
    delivered: 0,
    retrying: 0,
    deadLetter: 0,
    successRate: 100,
    avgLatencyMs: 0,
  };
  const chaosConfig: ChaosConfig = chaosQuery.data ?? {
    receiverMode: "HEALTHY",
    backoffMode: "DEMO",
  };

  const selectedEvent: WebhookEvent | null =
    events.find((evt) => evt.id === selectedEventId) ?? null;

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-400">
              <Webhook className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-base font-bold tracking-tight text-zinc-50">
                  LockstepQ
                </h1>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900 px-2.5 py-0.5 text-[11px] font-medium">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      isConnected
                        ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]"
                        : "animate-pulse bg-amber-400"
                    }`}
                  />
                  <span className={isConnected ? "text-emerald-300" : "text-amber-300"}>
                    {isConnected ? "Connected" : "Waking up..."}
                  </span>
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                Reliable Webhook Ingestion & Async Job Queue Engine
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setArchModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:text-zinc-100"
            >
              <BookOpen className="h-3.5 w-3.5 text-emerald-400" />
              Architecture
            </button>
            <span className="hidden items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900/70 px-3 py-1.5 font-mono text-[11px] text-zinc-400 sm:inline-flex">
              <Sparkles className="h-3 w-3 text-sky-400" />
              HMAC-SHA256 • BullMQ • DLQ
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6">
        {slowColdStart && !isConnected && (
          <div className="flex items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-amber-400" />
            <span>
              Waking up free-tier Render server (~30–50s on first visit)... Live stream will appear automatically once connected.
            </span>
          </div>
        )}

        <section className="space-y-3 rounded-xl border border-zinc-800/90 bg-zinc-900/60 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                1-Click Signed Webhook Triggers
              </h2>
              <p className="text-xs text-zinc-400">
                Signs payloads server-side with HMAC-SHA256 and runs the full ingestion & deduplication pipeline.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={triggerMutation.isPending}
                onClick={() => handleTrigger("single")}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 shadow-sm transition hover:bg-emerald-400 disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5" />
                Send Signed Webhook
              </button>

              <button
                type="button"
                disabled={triggerMutation.isPending}
                onClick={() => handleTrigger("burst")}
                className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-800/80 px-3.5 py-2 text-xs font-medium text-zinc-100 transition hover:bg-zinc-700 disabled:opacity-60"
              >
                <Zap className="h-3.5 w-3.5 text-amber-400" />
                Send Burst (5x)
              </button>

              <button
                type="button"
                disabled={triggerMutation.isPending}
                onClick={() => handleTrigger("duplicate")}
                className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-800/80 px-3.5 py-2 text-xs font-medium text-zinc-100 transition hover:bg-zinc-700 disabled:opacity-60"
              >
                <CopyCheck className="h-3.5 w-3.5 text-sky-400" />
                Test Idempotency (Duplicate Key)
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 border-t border-zinc-800/80 pt-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-zinc-400">Destination:</span>
              <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950/90 p-1">
                <button
                  type="button"
                  onClick={() => setDestinationMode("builtin")}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                    destinationMode === "builtin"
                      ? "bg-zinc-800 text-zinc-100 shadow-sm"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <Server className="h-3 w-3 text-emerald-400" />
                  Built-in Chaos Receiver
                </button>
                <button
                  type="button"
                  onClick={() => setDestinationMode("custom")}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                    destinationMode === "custom"
                      ? "bg-zinc-800 text-zinc-100 shadow-sm"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <Globe className="h-3 w-3 text-sky-400" />
                  Custom HTTPS URL
                </button>
              </div>
            </div>

            {destinationMode === "custom" && (
              <div className="flex flex-1 flex-col gap-1 sm:max-w-lg">
                <input
                  type="url"
                  value={customTargetUrl}
                  onChange={(e) => setCustomTargetUrl(e.target.value)}
                  placeholder="https://webhook.site/..."
                  aria-label="Custom HTTPS target URL"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 font-mono text-xs text-zinc-100 placeholder-zinc-500 focus:border-sky-500 focus:outline-none"
                />
                <p className="text-[11px] text-zinc-400">
                  Paste a webhook.site URL to inspect live HMAC-signed deliveries externally.
                </p>
              </div>
            )}
          </div>
        </section>

        <ChaosControlPanel
          config={chaosConfig}
          isUpdating={chaosMutation.isPending}
          onUpdate={(partial) => chaosMutation.mutate(partial)}
        />

        <KpiCards metrics={metrics} />

        <EventsTable
          events={events}
          metrics={metrics}
          filter={statusFilter}
          onFilterChange={setStatusFilter}
          onInspect={(evt) => setSelectedEventId(evt.id)}
          onReplay={(id) => replayMutation.mutate(id)}
          replayingId={replayMutation.isPending ? replayMutation.variables ?? null : null}
        />
      </main>

      <EventDrawer
        event={selectedEvent}
        onClose={() => setSelectedEventId(null)}
        onReplay={(id) => replayMutation.mutate(id)}
        isReplaying={replayMutation.isPending}
      />

      <ArchitectureModal
        open={archModalOpen}
        onClose={() => setArchModalOpen(false)}
      />

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-md rounded-xl border border-zinc-700/90 bg-zinc-900/95 p-4 shadow-2xl backdrop-blur-md">
          <div className="flex items-start gap-3">
            <AlertCircle
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                toast.tone === "error"
                  ? "text-rose-400"
                  : toast.tone === "info"
                    ? "text-sky-400"
                    : "text-emerald-400"
              }`}
            />
            <div>
              <div className="text-xs font-semibold text-zinc-100">{toast.title}</div>
              <p className="mt-1 text-xs leading-relaxed text-zinc-300">
                {toast.description}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
