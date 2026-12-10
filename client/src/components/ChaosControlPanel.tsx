import { Flame, Gauge, Info, ShieldAlert, Timer, Wifi } from "lucide-react";
import { BackoffMode, ChaosConfig, ReceiverMode } from "../types/webhook";

interface ChaosControlPanelProps {
  config: ChaosConfig;
  isUpdating: boolean;
  onUpdate: (partial: Partial<ChaosConfig>) => void;
}

const RECEIVER_MODES: Array<{
  value: ReceiverMode;
  label: string;
  description: string;
  Icon: typeof Wifi;
  activeClass: string;
}> = [
  {
    value: "HEALTHY",
    label: "200 OK (Healthy)",
    description: "25–80ms jitter",
    Icon: Wifi,
    activeClass: "border-emerald-500/60 bg-emerald-500/15 text-emerald-300",
  },
  {
    value: "FLAKY_500",
    label: "500 Error (Flaky)",
    description: "Upstream DB fail",
    Icon: Flame,
    activeClass: "border-rose-500/60 bg-rose-500/15 text-rose-300",
  },
  {
    value: "TIMEOUT",
    label: "Timeout (5s Hang)",
    description: "Hits 3s AbortController",
    Icon: Timer,
    activeClass: "border-amber-500/60 bg-amber-500/15 text-amber-300",
  },
  {
    value: "RATE_LIMIT_429",
    label: "429 Rate Limit",
    description: "Quota exceeded",
    Icon: ShieldAlert,
    activeClass: "border-orange-500/60 bg-orange-500/15 text-orange-300",
  },
];

const BACKOFF_MODES: Array<{
  value: BackoffMode;
  label: string;
}> = [
  {
    value: "DEMO",
    label: "Fast (2s → 4s → 8s)",
  },
  {
    value: "PROD",
    label: "Standard (5s → 30s → 2m)",
  },
];

const RECEIVER_STATUS_HINT: Record<ReceiverMode, { text: string; classes: string }> = {
  HEALTHY: {
    text: "Healthy: Delivering 200 OK",
    classes: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  },
  FLAKY_500: {
    text: "Fault Active: Returning 500 → Retries → DLQ",
    classes: "border-rose-500/30 bg-rose-500/10 text-rose-300",
  },
  TIMEOUT: {
    text: "Fault Active: 5s Hang → 3s Abort → DLQ",
    classes: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  },
  RATE_LIMIT_429: {
    text: "Fault Active: Returning 429 → Retries → DLQ",
    classes: "border-orange-500/30 bg-orange-500/10 text-orange-300",
  },
};

export function ChaosControlPanel({
  config,
  isUpdating,
  onUpdate,
}: ChaosControlPanelProps) {
  const statusHint = RECEIVER_STATUS_HINT[config.receiverMode];

  return (
    <section className="rounded-xl border border-zinc-800/90 bg-zinc-900/70 p-4 sm:p-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-zinc-100">
              Chaos Simulator & Retry Policy
            </h2>
            <span className="rounded-md border border-zinc-700/80 bg-zinc-800/80 px-2 py-0.5 text-[11px] font-medium text-zinc-400">
              Live Redis State
            </span>
            <span
              className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${statusHint.classes}`}
            >
              {statusHint.text}
            </span>
          </div>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-zinc-400">
            <Info className="h-3.5 w-3.5 shrink-0 text-sky-400" />
            <span>
              Try switching to <strong className="text-zinc-200">500 Error</strong> →{" "}
              <strong className="text-zinc-200">Send Webhook</strong> → Watch 3 retries hit DLQ → Switch back to{" "}
              <strong className="text-zinc-200">200 OK</strong> → Click{" "}
              <strong className="text-zinc-200">Replay</strong>.
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-400">
            <Gauge className="h-3.5 w-3.5" />
            Backoff:
          </span>
          <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950/90 p-1">
            {BACKOFF_MODES.map((mode) => {
              const active = config.backoffMode === mode.value;
              return (
                <button
                  key={mode.value}
                  type="button"
                  disabled={isUpdating}
                  onClick={() => onUpdate({ backoffMode: mode.value })}
                  className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                    active
                      ? "bg-zinc-800 text-zinc-100 shadow-sm"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <span>{mode.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {RECEIVER_MODES.map(({ value, label, description, Icon, activeClass }) => {
          const active = config.receiverMode === value;
          return (
            <button
              key={value}
              type="button"
              disabled={isUpdating}
              onClick={() => onUpdate({ receiverMode: value })}
              className={`flex items-center justify-between rounded-lg border px-3.5 py-2.5 text-left transition ${
                active
                  ? activeClass
                  : "border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
              }`}
            >
              <div>
                <div className="text-xs font-semibold">{label}</div>
                <div className="mt-0.5 text-[11px] opacity-80">{description}</div>
              </div>
              <Icon className="h-4 w-4 shrink-0" />
            </button>
          );
        })}
      </div>
    </section>
  );
}
