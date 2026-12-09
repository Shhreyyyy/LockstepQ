import { Activity, AlertOctagon, CheckCircle, Gauge, RefreshCw } from "lucide-react";
import { EventsMetrics } from "../types/webhook";

interface KpiCardsProps {
  metrics: EventsMetrics;
}

export function KpiCards({ metrics }: KpiCardsProps) {
  const cards = [
    {
      label: "Total Events",
      value: metrics.total.toLocaleString(),
      subtext: "Ingested & tracked",
      Icon: Activity,
      accent: "text-zinc-200",
      iconBg: "bg-zinc-800/80 text-zinc-300",
    },
    {
      label: "Delivery Success Rate",
      value: `${metrics.successRate}%`,
      subtext: `${metrics.delivered} delivered`,
      Icon: CheckCircle,
      accent: "text-emerald-400",
      iconBg: "bg-emerald-500/10 text-emerald-400",
    },
    {
      label: "Avg Latency",
      value: `${metrics.avgLatencyMs} ms`,
      subtext: "Across all attempts",
      Icon: Gauge,
      accent: "text-sky-400",
      iconBg: "bg-sky-500/10 text-sky-400",
    },
    {
      label: "Active Retries",
      value: metrics.retrying.toLocaleString(),
      subtext: "In BullMQ backoff",
      Icon: RefreshCw,
      accent: metrics.retrying > 0 ? "text-amber-400" : "text-zinc-200",
      iconBg: "bg-amber-500/10 text-amber-400",
    },
    {
      label: "Dead-Letter Queue",
      value: metrics.deadLetter.toLocaleString(),
      subtext: "Exhausted max attempts",
      Icon: AlertOctagon,
      accent: metrics.deadLetter > 0 ? "text-rose-400" : "text-zinc-200",
      iconBg: "bg-rose-500/10 text-rose-400",
    },
  ];

  return (
    <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
      {cards.map(({ label, value, subtext, Icon, accent, iconBg }) => (
        <div
          key={label}
          className="rounded-xl border border-zinc-800/90 bg-zinc-900/70 p-4 shadow-sm backdrop-blur-sm"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-400">{label}</span>
            <span className={`rounded-lg p-1.5 ${iconBg}`}>
              <Icon className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className={`mt-2 text-2xl font-semibold tracking-tight ${accent}`}>
            {value}
          </div>
          <p className="mt-1 text-xs text-zinc-500">{subtext}</p>
        </div>
      ))}
    </section>
  );
}
