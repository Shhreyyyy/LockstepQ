import { Check, Clock, Copy, RotateCcw, ShieldCheck, X } from "lucide-react";
import { useState } from "react";
import { WebhookEvent } from "../types/webhook";
import { StatusBadge } from "./StatusBadge";

interface EventDrawerProps {
  event: WebhookEvent | null;
  onClose: () => void;
  onReplay: (eventId: string) => void;
  isReplaying: boolean;
}

export function EventDrawer({
  event,
  onClose,
  onReplay,
  isReplaying,
}: EventDrawerProps) {
  const [copiedField, setCopiedField] = useState<string | null>(null);

  if (!event) return null;

  const copyText = async (field: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-xs">
      <div
        className="absolute inset-0"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside className="relative z-10 flex h-full w-full max-w-2xl flex-col border-l border-zinc-800 bg-zinc-950 shadow-2xl">
        <div className="flex items-start justify-between border-b border-zinc-800 px-6 py-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h3 className="font-mono text-sm font-semibold text-zinc-100">
                {event.eventType}
              </h3>
              <StatusBadge status={event.status} />
            </div>
            <p className="mt-1 font-mono text-xs text-zinc-500">
              Event ID: {event.id}
            </p>
            {event.endpoint?.targetUrl && (
              <p className="mt-0.5 break-all font-mono text-[11px] text-zinc-400">
                Target: {event.endpoint.targetUrl}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-400 transition hover:text-zinc-100"
            aria-label="Close inspector"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
            <div className="space-y-1">
              <div className="text-xs font-medium text-zinc-400">
                Delivery Progress
              </div>
              <div className="text-sm font-semibold text-zinc-100">
                Attempt {event.attemptCount} of {event.maxAttempts}
                {event.nextRetryAt && event.status === "RETRYING" && (
                  <span className="ml-2 text-xs font-normal text-amber-300">
                    • Next retry at {new Date(event.nextRetryAt).toLocaleTimeString()}
                  </span>
                )}
              </div>
              {event.lastError && (
                <p className="text-xs text-rose-400">{event.lastError}</p>
              )}
            </div>

            <button
              type="button"
              disabled={isReplaying}
              onClick={() => onReplay(event.id)}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-60"
            >
              <RotateCcw className={`h-3.5 w-3.5 ${isReplaying ? "animate-spin" : ""}`} />
              {isReplaying ? "Replaying..." : "Replay Failed Job"}
            </button>
          </div>

          <div className="space-y-3">
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                  x-idempotency-key
                </span>
                <button
                  type="button"
                  onClick={() => copyText("idem", event.idempotencyKey)}
                  className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200"
                >
                  {copiedField === "idem" ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-400" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" /> Copy
                    </>
                  )}
                </button>
              </div>
              <p className="mt-1.5 break-all font-mono text-xs text-zinc-200">
                {event.idempotencyKey}
              </p>
            </div>

            <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                  x-webhook-signature (HMAC-SHA256)
                </span>
                <button
                  type="button"
                  onClick={() => copyText("sig", event.signature)}
                  className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200"
                >
                  {copiedField === "sig" ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-400" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" /> Copy
                    </>
                  )}
                </button>
              </div>
              <p className="mt-1.5 break-all font-mono text-xs text-emerald-300/90">
                {event.signature}
              </p>
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                JSON Payload
              </h4>
              <button
                type="button"
                onClick={() =>
                  copyText("payload", JSON.stringify(event.payload, null, 2))
                }
                className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200"
              >
                {copiedField === "payload" ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-400" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" /> Copy JSON
                  </>
                )}
              </button>
            </div>
            <pre className="max-h-64 overflow-auto rounded-xl border border-zinc-800 bg-zinc-900/80 p-4 font-mono text-xs leading-relaxed text-zinc-200">
              {JSON.stringify(event.payload, null, 2)}
            </pre>
          </div>

          <div>
            <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Delivery Attempts Timeline ({event.attempts.length})
            </h4>

            {event.attempts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-900/30 p-5 text-center text-xs text-zinc-500">
                Waiting for worker to execute first delivery attempt...
              </div>
            ) : (
              <ol className="relative space-y-4 border-l border-zinc-800 pl-5">
                {event.attempts.map((attempt) => {
                  const isOk =
                    attempt.httpStatus !== null &&
                    attempt.httpStatus >= 200 &&
                    attempt.httpStatus < 300;

                  return (
                    <li key={attempt.id} className="relative">
                      <span
                        className={`absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-zinc-950 ${
                          isOk ? "bg-emerald-400" : "bg-rose-400"
                        }`}
                      />
                      <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-zinc-200">
                              Attempt #{attempt.attemptNumber}
                            </span>
                            <span
                              className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                                isOk
                                  ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
                                  : "border-rose-500/30 bg-rose-500/15 text-rose-300"
                              }`}
                            >
                              {attempt.httpStatus ? `HTTP ${attempt.httpStatus}` : "TIMEOUT / ERR"}
                            </span>
                            <span className="font-mono text-xs text-zinc-400">
                              {attempt.latencyMs} ms
                            </span>
                          </div>
                          <span className="flex items-center gap-1 text-[11px] text-zinc-500">
                            <Clock className="h-3 w-3" />
                            {new Date(attempt.createdAt).toLocaleTimeString()}
                          </span>
                        </div>

                        {(attempt.errorMessage || attempt.responseBody) && (
                          <pre className="mt-2.5 overflow-x-auto rounded-lg border border-zinc-800/80 bg-zinc-950/90 p-2.5 font-mono text-[11px] text-zinc-300">
                            {attempt.errorMessage || attempt.responseBody}
                          </pre>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
