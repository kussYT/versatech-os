import type { WebsiteMonitoringV2 } from "@/lib/website/status";
import { unknownMonitoring } from "@/lib/website/status";
import {
  monitoringAlerts,
  type MonitorAvailability,
  type MonitorIncidentKind,
} from "./evaluate";

export const MONITORING_INCIDENT_LIMIT = 5;

export type StoredCheck = {
  httpStatus: number | null;
  availability: MonitorAvailability;
  sslValid: boolean | null;
  sslExpiresAt: Date | null;
  responseTimeMs: number | null;
  errorCode: string | null;
  checkedAt: Date;
};

export type StoredIncident = {
  id: string;
  kind: MonitorIncidentKind;
  startedAt: Date;
  resolvedAt: Date | null;
  summary: string;
};

function byRecency(left: StoredIncident, right: StoredIncident) {
  const leftOpen = left.resolvedAt === null ? 0 : 1;
  const rightOpen = right.resolvedAt === null ? 0 : 1;
  return (
    leftOpen - rightOpen ||
    right.startedAt.getTime() - left.startedAt.getTime() ||
    left.id.localeCompare(right.id)
  );
}

export function buildMonitoringView(
  check: StoredCheck | null,
  incidents: readonly StoredIncident[],
  now: Date,
): WebsiteMonitoringV2 {
  const recent = [...incidents]
    .sort(byRecency)
    .slice(0, MONITORING_INCIDENT_LIMIT)
    .map((incident) => ({
      id: incident.id,
      kind: incident.kind,
      startedAt: incident.startedAt.toISOString(),
      resolvedAt: incident.resolvedAt?.toISOString() ?? null,
      summary: incident.summary,
    }));

  if (!check) {
    return { ...unknownMonitoring(), incidents: recent };
  }

  return {
    httpStatus: check.httpStatus,
    availability: check.availability,
    sslValid: check.sslValid,
    sslExpiresAt: check.sslExpiresAt?.toISOString() ?? null,
    responseTimeMs: check.responseTimeMs,
    lastCheckedAt: check.checkedAt.toISOString(),
    incidents: recent,
    alerts: monitoringAlerts(check, now),
  };
}
