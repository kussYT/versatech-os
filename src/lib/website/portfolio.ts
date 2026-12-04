/**
 * Vue cockpit « État des sites » — agrégat de `buildWebsiteStatus` par entreprise.
 *
 * Aucune règle de statut ici : tout passe par `buildWebsiteStatus`
 * (LIVE = ProjectStatus.COMPLETED, monitoring toujours null en V1).
 */

import {
  buildWebsiteStatus,
  WEBSITE_STATUS_LABELS,
  type WebsiteContractInput,
  type WebsiteMaintenanceView,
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

export type WebsiteCompanyInput = {
  id: string;
  name: string;
  website: string | null;
  websiteProjectId: string | null;
  projects: readonly WebsiteProjectInput[];
  contracts: readonly WebsiteContractInput[];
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
      });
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

  return { rows, unresolved, counts };
}

export function filterPortfolioRows(
  rows: readonly WebsitePortfolioRow[],
  status: PortfolioStatusCode | null,
) {
  return status ? rows.filter((row) => row.status === status) : [...rows];
}
