import { ArrowRight, Database, Layers, Server, ShieldCheck, X } from "lucide-react";

interface ArchitectureModalProps {
  open: boolean;
  onClose: () => void;
}

export function ArchitectureModal({ open, onClose }: ArchitectureModalProps) {
  if (!open) return null;

  const stages = [
    {
      title: "1. Ingestion & HMAC Gate",
      detail:
        "Express captures exact raw bytes, verifies sha256 HMAC with crypto.timingSafeEqual, and validates payloads via Zod.",
      Icon: ShieldCheck,
    },
    {
      title: "2. Idempotency & Persistence",
      detail:
        "PostgreSQL enforces unique idempotencyKey constraints (returning 409 Conflict on duplicates) and persists event state.",
      Icon: Database,
    },
    {
      title: "3. BullMQ + Redis Queue",
      detail:
        "Accepted events (202) enqueue into webhook-delivery with custom exponential backoff and DLQ routing on exhaustion.",
      Icon: Layers,
    },
    {
      title: "4. Async Worker & Chaos Target",
      detail:
        "Worker delivers via native fetch with a 3,000ms AbortController timeout, logs latency, and updates DeliveryAttempt timeline.",
      Icon: Server,
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-2xl rounded-2xl border border-zinc-800 bg-zinc-950 p-6 shadow-2xl">
        <div className="flex items-start justify-between border-b border-zinc-800 pb-4">
          <div>
            <h3 className="text-base font-semibold text-zinc-100">
              LockstepQ System Architecture
            </h3>
            <p className="mt-1 text-xs text-zinc-400">
              Reliable Webhook Ingestion, Idempotency Deduplication, Exponential Backoff & DLQ
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-400 hover:text-zinc-100"
            aria-label="Close architecture modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {stages.map(({ title, detail, Icon }) => (
            <div
              key={title}
              className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                <Icon className="h-4 w-4" />
                {title}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-zinc-400">{detail}</p>
            </div>
          ))}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/40 px-4 py-3 font-mono text-[11px] text-zinc-300">
          <span>POST /api/webhooks/ingest</span>
          <ArrowRight className="h-3 w-3 text-zinc-500" />
          <span>Postgres (Idempotency)</span>
          <ArrowRight className="h-3 w-3 text-zinc-500" />
          <span>BullMQ / Redis</span>
          <ArrowRight className="h-3 w-3 text-zinc-500" />
          <span>Worker (3s Timeout)</span>
          <ArrowRight className="h-3 w-3 text-zinc-500" />
          <span>DELIVERED / DLQ</span>
        </div>
      </div>
    </div>
  );
}
