import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { logServerError } from "@/lib/observability/log-error";
import {
  planIncidentActions,
  type IncidentAction,
  type MonitorAvailability,
  type MonitorIncidentKind,
} from "./evaluate";
import type { RecordCheckInput } from "./run";
import {
  buildMonitoringView,
  type StoredCheck,
  type StoredIncident,
} from "./view";
import type { WebsiteMonitoringV2 } from "@/lib/website/status";

const RECENT_INCIDENT_DAYS = 30;
const INCIDENT_LOAD_LIMIT = 500;

type LatestCheckRow = {
  companyId: string;
  httpStatus: number | null;
  availability: MonitorAvailability;
  sslValid: boolean | null;
  sslExpiresAt: Date | null;
  responseTimeMs: number | null;
  errorCode: string | null;
  checkedAt: Date;
};

/** Dernier contrôle par entreprise (`DISTINCT ON` sur l'index companyId, checkedAt DESC). */
export async function loadLatestChecks(
  companyIds: readonly string[],
): Promise<Map<string, StoredCheck>> {
  const latest = new Map<string, StoredCheck>();
  if (companyIds.length === 0) {
    return latest;
  }

  const rows = await prisma.$queryRaw<LatestCheckRow[]>(Prisma.sql`
    SELECT DISTINCT ON ("companyId")
      "companyId", "httpStatus", "availability", "sslValid", "sslExpiresAt",
      "responseTimeMs", "errorCode", "checkedAt"
    FROM "WebsiteCheck"
    WHERE "companyId" IN (${Prisma.join(companyIds)})
    ORDER BY "companyId", "checkedAt" DESC
  `);

  for (const row of rows) {
    latest.set(row.companyId, {
      httpStatus: row.httpStatus,
      availability: row.availability,
      sslValid: row.sslValid,
      sslExpiresAt: row.sslExpiresAt,
      responseTimeMs: row.responseTimeMs,
      errorCode: row.errorCode,
      checkedAt: row.checkedAt,
    });
  }
  return latest;
}

/**
 * Lecture seule pour le rendu : jamais d'appel réseau. Une erreur (ex. migration pas encore
 * appliquée) est journalisée et dégrade en « aucun contrôle » sans casser la page.
 */
export async function loadMonitoringByCompany(
  companyIds: readonly string[],
  now: Date,
): Promise<Map<string, WebsiteMonitoringV2>> {
  const result = new Map<string, WebsiteMonitoringV2>();
  if (companyIds.length === 0) {
    return result;
  }

  try {
    const since = new Date(now.getTime() - RECENT_INCIDENT_DAYS * 86_400_000);
    const [checks, incidents] = await Promise.all([
      loadLatestChecks(companyIds),
      prisma.websiteIncident.findMany({
        where: {
          companyId: { in: [...companyIds] },
          OR: [{ resolvedAt: null }, { startedAt: { gte: since } }],
        },
        orderBy: { startedAt: "desc" },
        take: INCIDENT_LOAD_LIMIT,
      }),
    ]);

    const incidentsByCompany = new Map<string, StoredIncident[]>();
    for (const incident of incidents) {
      const list = incidentsByCompany.get(incident.companyId) ?? [];
      list.push({
        id: incident.id,
        kind: incident.kind,
        startedAt: incident.startedAt,
        resolvedAt: incident.resolvedAt,
        summary: incident.summary,
      });
      incidentsByCompany.set(incident.companyId, list);
    }

    for (const companyId of companyIds) {
      const check = checks.get(companyId) ?? null;
      const list = incidentsByCompany.get(companyId) ?? [];
      if (check || list.length > 0) {
        result.set(companyId, buildMonitoringView(check, list, now));
      }
    }
  } catch (error) {
    logServerError("website-monitoring", error);
    result.clear();
  }

  return result;
}

export async function recordWebsiteCheck({ companyId, url, result, checkedAt }: RecordCheckInput) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`website-monitoring:${companyId}`}))`;

    const open = await tx.websiteIncident.findMany({
      where: { companyId, resolvedAt: null },
      select: { id: true, kind: true },
    });

    await tx.websiteCheck.create({
      data: {
        companyId,
        url,
        httpStatus: result.httpStatus,
        availability: result.availability,
        sslValid: result.sslValid,
        sslExpiresAt: result.sslExpiresAt,
        responseTimeMs: result.responseTimeMs,
        errorCode: result.errorCode,
        checkedAt,
      },
    });

    const actions: IncidentAction[] = planIncidentActions(
      {
        availability: result.availability,
        httpStatus: result.httpStatus,
        sslValid: result.sslValid,
        sslExpiresAt: result.sslExpiresAt,
        errorCode: result.errorCode,
      },
      open as { id: string; kind: MonitorIncidentKind }[],
      checkedAt,
    );

    for (const action of actions) {
      if (action.type === "open") {
        const incident = await tx.websiteIncident.create({
          data: { companyId, kind: action.kind, summary: action.summary, startedAt: checkedAt },
        });
        await tx.activityLog.create({
          data: {
            entityType: "Company",
            entityId: companyId,
            action: "website.incident_opened",
            metadata: { incidentId: incident.id, kind: action.kind, summary: action.summary },
          },
        });
      } else {
        await tx.websiteIncident.update({
          where: { id: action.incidentId },
          data: { resolvedAt: checkedAt },
        });
        await tx.activityLog.create({
          data: {
            entityType: "Company",
            entityId: companyId,
            action: "website.incident_resolved",
            metadata: { incidentId: action.incidentId, kind: action.kind },
          },
        });
      }
    }

    return actions;
  });
}
