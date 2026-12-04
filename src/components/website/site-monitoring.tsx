import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatDate, formatDateTime } from "@/lib/dates";
import type { WebsiteMonitoringAlertRow } from "@/lib/website/portfolio";
import type { WebsiteMonitoringV2 } from "@/lib/website/status";

const AVAILABILITY_LABELS = {
  UP: "En ligne",
  DOWN: "Hors ligne",
  UNKNOWN: "Non vérifié",
} as const;

const AVAILABILITY_STYLES = {
  UP: "bg-success/12 text-emerald-700",
  DOWN: "bg-danger/12 text-danger",
  UNKNOWN: "bg-white/60 text-faint",
} as const;

export function MonitoringSummary({ monitoring }: { monitoring: WebsiteMonitoringV2 | null }) {
  if (!monitoring) {
    return null;
  }
  const availability = monitoring.availability ?? "UNKNOWN";
  const sslAlert = monitoring.alerts.some((alert) => alert.kind === "ssl");

  return (
    <div className="space-y-0.5 text-meta">
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium",
          AVAILABILITY_STYLES[availability],
        )}
      >
        <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
        {AVAILABILITY_LABELS[availability]}
        {monitoring.httpStatus ? ` · ${monitoring.httpStatus}` : ""}
      </span>
      {monitoring.lastCheckedAt ? (
        <p className="text-faint">
          {monitoring.responseTimeMs !== null ? `${monitoring.responseTimeMs} ms · ` : ""}
          vérifié {formatDateTime(monitoring.lastCheckedAt)}
        </p>
      ) : (
        <p className="text-faint">Aucun contrôle pour l&apos;instant</p>
      )}
      {monitoring.sslExpiresAt ? (
        <p className={sslAlert ? "font-medium text-danger" : "text-faint"}>
          SSL {monitoring.sslValid === false ? "invalide · " : ""}jusqu&apos;au{" "}
          {formatDate(monitoring.sslExpiresAt)}
        </p>
      ) : null}
    </div>
  );
}

export function MonitoringAlertList({
  alerts,
  className,
}: {
  alerts: readonly WebsiteMonitoringAlertRow[];
  className?: string;
}) {
  if (alerts.length === 0) {
    return null;
  }

  return (
    <ul className={cn("space-y-1.5", className)}>
      {alerts.map((alert) => (
        <li key={`${alert.companyId}:${alert.kind}`}>
          <Link
            href={alert.href}
            className="flex items-start gap-2 rounded-2xl px-1.5 py-1.5 transition-colors duration-hover hover:bg-white/55"
          >
            <span
              className={cn(
                "mt-0.5 inline-flex shrink-0 rounded-full px-2 py-0.5 text-badge font-semibold uppercase tracking-wide",
                alert.kind === "down" ? "bg-danger/12 text-danger" : "bg-warning/15 text-warning",
              )}
            >
              {alert.kind === "down" ? "Down" : "SSL"}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-body font-medium text-foreground">
                {alert.companyName}
                {alert.host ? <span className="font-normal text-muted"> · {alert.host}</span> : null}
              </span>
              <span className="block text-meta text-muted">{alert.message}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function SitesAlertsCard({
  alerts,
  title = "Alertes supervision",
}: {
  alerts: readonly WebsiteMonitoringAlertRow[];
  title?: string;
}) {
  if (alerts.length === 0) {
    return null;
  }

  return (
    <section
      className="glass-card border border-danger/25 p-4 sm:p-5"
      aria-label={title}
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-section text-foreground">
          <AlertTriangle className="size-4 text-danger" aria-hidden="true" />
          {title}
          <span className="tabular-nums text-faint">{alerts.length}</span>
        </h2>
        <Link href="/sites" className="text-meta font-medium text-primary hover:text-primary-hover">
          État des sites →
        </Link>
      </div>
      <MonitoringAlertList alerts={alerts} className="mt-3" />
    </section>
  );
}
