import Link from "next/link";
import {
  AlertTriangle,
  Banknote,
  FileText,
  FolderKanban,
  type LucideIcon,
} from "lucide-react";
import { formatMoney } from "@/lib/crm/form-data";
import type {
  DashboardActiveProjects,
  DashboardFinance,
  DashboardUrgentFollowUps,
  DashboardWaitingQuotes,
} from "@/lib/queries/dashboard-home";
import { cn } from "@/lib/cn";

type HomeKpisProps = {
  finance: DashboardFinance;
  waitingQuotes: DashboardWaitingQuotes;
  activeProjects: DashboardActiveProjects;
  urgentFollowUps: DashboardUrgentFollowUps;
};

type Kpi = {
  label: string;
  value: string;
  hint: string;
  href: string;
  linkLabel: string;
  icon: LucideIcon;
  highlight?: boolean;
  tag: string;
};

export function HomeKpis({
  finance,
  waitingQuotes,
  activeProjects,
  urgentFollowUps,
}: HomeKpisProps) {
  // Total = retard + dues aujourd'hui (même agrégat que HomeWatch) — pas seulement overdue.
  const priorityCount = urgentFollowUps.count + urgentFollowUps.todayCount;
  const urgentHintParts = [
    urgentFollowUps.count > 0
      ? `${urgentFollowUps.count} en retard`
      : null,
    urgentFollowUps.todayCount > 0
      ? `${urgentFollowUps.todayCount} aujourd'hui`
      : null,
    urgentFollowUps.quoteCount > 0
      ? `${urgentFollowUps.quoteCount} devis`
      : null,
    urgentFollowUps.paymentHint
      ? `${urgentFollowUps.paymentHint.overdueCount} paiement${urgentFollowUps.paymentHint.overdueCount === 1 ? "" : "s"}`
      : null,
  ].filter(Boolean);

  // Ordre contrat brief : Projets actifs, Devis en attente, CA encaissé, Actions prioritaires.
  // Une carte bleue = CA encaissé (paiements confirmés uniquement, jamais devis signé).
  const kpis: Kpi[] = [
    {
      label: "Projets actifs",
      value: String(activeProjects.count),
      hint:
        activeProjects.inDevelopmentCount > 0
          ? `${activeProjects.inDevelopmentCount} avec date de début`
          : "Aucun démarré avec date",
      href: "/projets",
      linkLabel: "Voir les projets",
      icon: FolderKanban,
      tag: "En cours",
    },
    {
      label: "Devis en attente",
      value: String(waitingQuotes.count),
      hint:
        waitingQuotes.count > 0
          ? formatMoney(waitingQuotes.totalAmount)
          : "Aucun devis ouvert",
      href: "/devis",
      linkLabel: "Voir les devis",
      icon: FileText,
      tag: waitingQuotes.count > 0 ? "À suivre" : "OK",
    },
    {
      label: "CA encaissé",
      value: formatMoney(finance.collected),
      hint: "Paiements confirmés uniquement",
      href: "/finances",
      linkLabel: "Voir les finances",
      icon: Banknote,
      highlight: true,
      tag: "Encaissé",
    },
    {
      label: "Actions prioritaires",
      value: String(priorityCount),
      hint:
        urgentHintParts.length > 0
          ? urgentHintParts.join(" • ")
          : "Aucune action prioritaire",
      href: "/relances",
      linkLabel: "Voir les actions",
      icon: AlertTriangle,
      tag: priorityCount > 0 ? "Urgent" : "OK",
    },
  ];

  return (
    <section aria-labelledby="home-kpi-heading">
      <h2 id="home-kpi-heading" className="sr-only">
        Indicateurs du jour
      </h2>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-3.5">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <article
              key={kpi.label}
              className={cn(
                "vos-hover-lift group relative flex min-h-[7.75rem] flex-col overflow-hidden p-3.5 sm:min-h-[8.5rem] sm:p-4",
                kpi.highlight ? "vos-kpi-highlight" : "glass-card",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span
                  className={cn(
                    "inline-flex size-8 items-center justify-center rounded-full border",
                    kpi.highlight
                      ? "border-white/35 bg-white/15 text-white"
                      : "border-white/80 bg-white/70 text-primary",
                  )}
                >
                  <Icon className="size-4" aria-hidden="true" strokeWidth={1.75} />
                </span>
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[0.65rem] font-semibold tracking-normal normal-case",
                    kpi.highlight
                      ? "bg-white/15 text-white"
                      : "bg-white/70 text-[#264c85]",
                  )}
                >
                  {kpi.tag}
                </span>
              </div>
              <p
                className={cn(
                  "mt-3 text-[1.55rem] font-semibold tracking-tight tabular-nums",
                  kpi.highlight ? "text-white" : "text-foreground",
                )}
              >
                {kpi.value}
              </p>
              <p
                className={cn(
                  "mt-0.5 text-meta font-medium",
                  kpi.highlight ? "text-white" : "text-foreground",
                )}
              >
                {kpi.label}
              </p>
              <p
                className={cn(
                  "mt-0.5 text-[0.68rem]",
                  kpi.highlight ? "text-[#d8e9ff]" : "text-muted",
                )}
              >
                {kpi.hint}
              </p>
              <Link
                href={kpi.href}
                className={cn(
                  "mt-auto pt-3 text-meta font-medium transition-colors duration-hover",
                  kpi.highlight
                    ? "text-white/90 hover:text-white"
                    : "text-primary hover:text-primary-hover",
                )}
              >
                {kpi.linkLabel} →
              </Link>
            </article>
          );
        })}
      </div>
    </section>
  );
}
