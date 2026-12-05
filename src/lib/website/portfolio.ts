/**
 * Vue cockpit « État des sites » — agrégat de `buildWebsiteStatus` par entreprise.
 *
 * Aucune règle de statut ici : tout passe par `buildWebsiteStatus`
 * (LIVE = ProjectStatus.COMPLETED). Le monitoring HTTP/SSL est fourni par ligne (VTOS-14) ;
 * les sites IN_DEVELOPMENT / LIVE / MAINTENANCE avec URL sont sondés et alertés
 * (préprod / preview inclus — HUD widget + worker).
 */

import {
  buildWebsiteStatus,
  WEBSITE_STATUS_LABELS,
  type WebsiteContractInput,
  type WebsiteMaintenanceView,
  type WebsiteMonitoringV2,
  type WebsiteProjectInput,
  type WebsiteProjectView,
  type WebsiteStatusCode,
  type WebsiteUrlView,
} from "@/lib/website/status";

export const PORTFOLIO_STATUSES = [
  "IN_DEVELOPMENT",
  "LIVE",
  "MAINTENANCE",
  "INACTIVE",
] as const satisfies readonly WebsiteStatusCode[];

export type PortfolioStatusCode = (typeof PORTFOLIO_STATUSES)[number];

/**
 * Statuts portfolio éligibles au worker HTTP/SSL (VTOS-14) et au HUD widget.
 * IN_DEVELOPMENT inclus : préprod / preview ont une URL à surveiller sans inventer un go-live.
 */
export const MONITORED_PORTFOLIO_STATUSES = [
  "IN_DEVELOPMENT",
  "LIVE",
  "MAINTENANCE",
] as const satisfies readonly PortfolioStatusCode[];

export type MonitoredPortfolioStatus = (typeof MONITORED_PORTFOLIO_STATUSES)[number];

export function isMonitoredPortfolioStatus(
  status: PortfolioStatusCode | WebsiteStatusCode | null | undefined,
): status is MonitoredPortfolioStatus {
  return status != null && (MONITORED_PORTFOLIO_STATUSES as readonly string[]).includes(status);
}

export type WebsiteCompanyInput = {
  id: string;
  name: string;
  website: string | null;
  websiteProjectId: string | null;
  projects: readonly WebsiteProjectInput[];
  contracts: readonly WebsiteContractInput[];
  monitoring?: WebsiteMonitoringV2 | null;
};

export type WebsitePortfolioRow = {
  companyId: string;
  companyName: string;
  href: string;
  url: WebsiteUrlView | null;
  status: PortfolioStatusCode;
  project: WebsiteProjectView | null;
  /** ISO — `Project.completedAt` uniquement, jamais inventée. */
  goLiveAt: string | null;
  maintenance: WebsiteMaintenanceView | null;
  selectedExplicitly: boolean;
  monitoring: WebsiteMonitoringV2 | null;
};

/** Alerte de supervision d'un site en ligne : DOWN ou SSL (< 14 j, expiré ou invalide). */
export type WebsiteMonitoringAlertRow = {
  companyId: string;
  companyName: string;
  href: string;
  host: string | null;
  kind: "down" | "ssl";
  message: string;
};

/** Entreprise avec URL ou projet mais sans statut site dérivable. */
export type WebsiteUnresolvedRow = {
  companyId: string;
  companyName: string;
  href: string;
  url: WebsiteUrlView | null;
  project: WebsiteProjectView | null;
};

export type WebsitePortfolio = {
  rows: WebsitePortfolioRow[];
  unresolved: WebsiteUnresolvedRow[];
  counts: Record<PortfolioStatusCode, number>;
  monitoringAlerts: WebsiteMonitoringAlertRow[];
};

export function isPortfolioStatus(value: WebsiteStatusCode | null): value is PortfolioStatusCode {
  return value != null && (PORTFOLIO_STATUSES as readonly string[]).includes(value);
}

export function parsePortfolioStatusFilter(
  value: string | string[] | undefined | null,
): PortfolioStatusCode | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) {
    return null;
  }
  return (PORTFOLIO_STATUSES as readonly string[]).includes(raw) ? (raw as PortfolioStatusCode) : null;
}

export function portfolioStatusLabel(status: PortfolioStatusCode) {
  return WEBSITE_STATUS_LABELS[status];
}

const STATUS_ORDER = new Map<PortfolioStatusCode, number>(
  PORTFOLIO_STATUSES.map((status, index) => [status, index]),
);

function compareNames(left: string, right: string) {
  return left.localeCompare(right, "fr", { sensitivity: "base" });
}

export function buildWebsitePortfolio(
  companies: readonly WebsiteCompanyInput[],
  now: Date = new Date(),
): WebsitePortfolio {
  const rows: WebsitePortfolioRow[] = [];
  const unresolved: WebsiteUnresolvedRow[] = [];
  const monitoringAlerts: WebsiteMonitoringAlertRow[] = [];
  const counts: Record<PortfolioStatusCode, number> = {
    IN_DEVELOPMENT: 0,
    LIVE: 0,
    MAINTENANCE: 0,
    INACTIVE: 0,
  };

  for (const company of companies) {
    const view = buildWebsiteStatus({
      website: company.website,
      projects: company.projects,
      contracts: company.contracts,
      selectedProjectId: company.websiteProjectId,
      monitoring: company.monitoring,
      now,
    });
    const href = `/entreprises/${company.id}`;

    if (isPortfolioStatus(view.status)) {
      counts[view.status] += 1;
      rows.push({
        companyId: company.id,
        companyName: company.name,
        href,
        url: view.url,
        status: view.status,
        project: view.project,
        goLiveAt: view.goLive?.at ?? null,
        maintenance: view.maintenance,
        selectedExplicitly: view.project?.source === "explicit",
        monitoring: view.monitoring,
      });
      if (isMonitoredPortfolioStatus(view.status) && view.url) {
        for (const alert of view.monitoring?.alerts ?? []) {
          monitoringAlerts.push({
            companyId: company.id,
            companyName: company.name,
            href,
            host: view.url?.host ?? null,
            kind: alert.kind,
            message: alert.message,
          });
        }
      }
      continue;
    }

    if (view.status === null) {
      unresolved.push({
        companyId: company.id,
        companyName: company.name,
        href,
        url: view.url,
        project: view.project,
      });
    }
  }

  rows.sort(
    (left, right) =>
      (STATUS_ORDER.get(left.status) ?? 0) - (STATUS_ORDER.get(right.status) ?? 0) ||
      compareNames(left.companyName, right.companyName) ||
      left.companyId.localeCompare(right.companyId),
  );
  unresolved.sort(
    (left, right) =>
      compareNames(left.companyName, right.companyName) || left.companyId.localeCompare(right.companyId),
  );

  monitoringAlerts.sort(
    (left, right) =>
      (left.kind === right.kind ? 0 : left.kind === "down" ? -1 : 1) ||
      compareNames(left.companyName, right.companyName) ||
      left.companyId.localeCompare(right.companyId),
  );

  return { rows, unresolved, counts, monitoringAlerts };
}

export function filterPortfolioRows(
  rows: readonly WebsitePortfolioRow[],
  status: PortfolioStatusCode | null,
) {
  return status ? rows.filter((row) => row.status === status) : [...rows];
}
