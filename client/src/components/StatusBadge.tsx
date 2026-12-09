import { AlertTriangle, CheckCircle2, Clock, Loader2, RefreshCw } from "lucide-react";
import { EventStatus } from "../types/webhook";

interface StatusBadgeProps {
  status: EventStatus;
}

const STATUS_STYLES: Record<
  EventStatus,
  {
    label: string;
    classes: string;
    Icon: typeof CheckCircle2;
    spin?: boolean;
  }
> = {
  PENDING: {
    label: "Pending",
    classes: "bg-zinc-800/90 text-zinc-300 border-zinc-700",
    Icon: Clock,
  },
  PROCESSING: {
    label: "Processing",
    classes: "bg-sky-500/15 text-sky-300 border-sky-500/30",
    Icon: Loader2,
    spin: true,
  },
  DELIVERED: {
    label: "Delivered",
    classes: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    Icon: CheckCircle2,
  },
  RETRYING: {
    label: "Retrying",
    classes: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    Icon: RefreshCw,
    spin: true,
  },
  DEAD_LETTER: {
    label: "Dead-Letter",
    classes: "bg-rose-500/15 text-rose-300 border-rose-500/30",
    Icon: AlertTriangle,
  },
};

export function StatusBadge({ status }: StatusBadgeProps) {
  const config = STATUS_STYLES[status];
  const { Icon } = config;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium tracking-tight ${config.classes}`}
    >
      <Icon className={`h-3 w-3 ${config.spin ? "animate-spin" : ""}`} />
      {config.label}
    </span>
  );
}
