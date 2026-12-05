import Link from "next/link";
import { ArrowUpRight, Globe } from "lucide-react";
import { WebsiteStatusBadge } from "@/components/crm/website-status-badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { MonitoringSummary, SitesAlertsCard } from "@/components/website/site-monitoring";
import { cn } from "@/lib/cn";
import { MAINTENANCE_STATUS_LABELS } from "@/lib/crm/constants";
import { formatDate, formatMoney } from "@/lib/crm/form-data";
import {
  filterPortfolioRows,
  PORTFOLIO_STATUSES,
  portfolioStatusLabel,
  type PortfolioStatusCode,
  type WebsitePortfolio,
  type WebsitePortfolioRow,
  type WebsiteUnresolvedRow,
} from "@/lib/website/portfolio";

type WebsitePortfolioViewProps = {
  portfolio: WebsitePortfolio;
  filter: PortfolioStatusCode | null;
};

export function WebsitePortfolioView({ portfolio, filter }: WebsitePortfolioViewProps) {
  const rows = filterPortfolioRows(portfolio.rows, filter);
  const total = portfolio.rows.length;

  return (
    <div className="space-y-4">
      <SitesAlertsCard alerts={portfolio.monitoringAlerts} />

      <nav aria-label="Filtrer par statut" className="flex flex-wrap gap-2">
        <FilterLink href="/sites" active={filter === null} label="Tous" count={total} />
        {PORTFOLIO_STATUSES.map((status) => (
          <FilterLink
            key={status}
            href={`/sites?statut=${status}`}
            active={filter === status}
            label={portfolioStatusLabel(status)}
            count={portfolio.counts[status]}
          />
        ))}
      </nav>

      <Card className="p-0">
        {rows.length === 0 ? (
          <div className="px-5">
            <EmptyState
              icon={Globe}
              title={total === 0 ? "Aucun site géré" : "Aucun site pour ce statut"}
              description={
                total === 0
                  ? portfolio.unresolved.length > 0
                    ? "Aucun statut site calculable : choisissez un projet site ci-dessous depuis la fiche entreprise."
                    : "Un site apparaît dès qu'une entreprise a un projet. Ajoutez l'URL sur la fiche entreprise."
                  : "Changez de filtre pour voir les autres sites."
              }
            />
          </div>
        ) : (
          <ul className="divide-y divide-white/60">
            {rows.map((row) => (
              <li key={row.companyId}>
                <SiteRow row={row} />
              </li>
            ))}
          </ul>
        )}
      </Card>

      {!filter && portfolio.unresolved.length > 0 ? (
        <Card className="p-5">
          <h2 className="text-section text-foreground">Sans statut site</h2>
          <p className="mt-1 text-meta text-muted">
            Aucun statut calculable (pas de projet site, ou projet abandonné) : choisissez le projet depuis la fiche entreprise.
          </p>
          <ul className="mt-3 divide-y divide-white/60">
            {portfolio.unresolved.map((row) => (
              <li key={row.companyId}>
                <UnresolvedRow row={row} />
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}

function FilterLink({
  href,
  active,
  label,
  count,
}: {
  href: string;
  active: boolean;
  label: string;
  count: number;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "inline-flex min-h-9 items-center gap-2 rounded-full border px-3 text-meta font-medium transition-colors",
        active
          ? "border-primary bg-primary/10 text-primary"
          : "border-white/70 bg-white/55 text-muted hover:border-primary/35 hover:text-foreground",
      )}
    >
      {label}
      <span className="tabular-nums text-faint">{count}</span>
    </Link>
  );
}

function SiteRow({ row }: { row: WebsitePortfolioRow }) {
  return (
    <div className="grid gap-3 px-5 py-4 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)] md:items-center">
      <div className="min-w-0 space-y-1">
        <Link
          href={row.href}
          className="block truncate text-body font-medium text-foreground hover:text-primary"
        >
          {row.companyName}
        </Link>
        {row.url ? (
          <a
            href={row.url.href}
            target="_blank"
            rel="noreferrer"
            className="inline-flex max-w-full items-center gap-1 text-meta text-primary hover:text-primary-hover"
          >
            <span className="truncate">{row.url.host}</span>
            <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="sr-only">Ouvrir le site</span>
          </a>
        ) : (
          <span className="text-meta text-faint">URL non renseignée</span>
        )}
      </div>

      <div className="space-y-1">
        <WebsiteStatusBadge status={row.status} />
        {row.project ? (
          <Link
            href={row.project.href}
            className="block truncate text-meta text-muted hover:text-primary"
          >
            {row.project.name}
            {row.selectedExplicitly ? " · choisi" : ""}
          </Link>
        ) : null}
        {row.url &&
        (row.status === "IN_DEVELOPMENT" || row.status === "LIVE" || row.status === "MAINTENANCE") ? (
          <MonitoringSummary monitoring={row.monitoring} />
        ) : null}
      </div>

      <div>
        <p className="text-meta text-faint">Mise en ligne</p>
        <p className="text-body text-foreground">{row.goLiveAt ? formatDate(row.goLiveAt) : "—"}</p>
      </div>

      <div>
        <p className="text-meta text-faint">Maintenance</p>
        {row.maintenance ? (
          <p className="text-body text-foreground">
            <span className="tabular-nums">{formatMoney(row.maintenance.monthlyAmount)}</span>
            <span className="text-meta text-muted"> / mois</span>
            <span className="block text-meta text-faint">
              {MAINTENANCE_STATUS_LABELS[row.maintenance.status]}
              {row.maintenance.started
                ? ` · depuis ${formatDate(row.maintenance.startDate)}`
                : ` · dès ${formatDate(row.maintenance.startDate)}`}
            </span>
          </p>
        ) : (
          <p className="text-body text-foreground">Aucun contrat</p>
        )}
      </div>
    </div>
  );
}

function UnresolvedRow({ row }: { row: WebsiteUnresolvedRow }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
      <Link href={row.href} className="text-body font-medium text-foreground hover:text-primary">
        {row.companyName}
      </Link>
      <span className="truncate text-meta text-muted">
        {row.url?.host ?? "—"}
        {row.project ? ` · ${row.project.name}` : ""}
      </span>
    </div>
  );
}
