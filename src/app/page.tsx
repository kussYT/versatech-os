import type { Metadata } from "next";
import Link from "next/link";
import { HomeCalendarCard } from "@/components/dashboard/home-calendar-card";
import { HomeHero } from "@/components/dashboard/home-hero";
import { HomeKpis } from "@/components/dashboard/home-kpis";
import { HomePriorityActions } from "@/components/dashboard/home-priority-actions";
import { HomeWatch } from "@/components/dashboard/home-watch";
import { MotionGroup, PageEnter } from "@/components/motion/animate-in";
import { PageHeader } from "@/components/layout/page-header";
import { SitesAlertsCard } from "@/components/website/site-monitoring";
import { requireAuthenticatedUser } from "@/lib/auth/dal";
import { formatLongDate } from "@/lib/dates";
import { loadDashboardHome } from "@/lib/queries/dashboard-home";
import { loadSiteMonitoringAlerts } from "@/lib/queries/websites";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Aujourd'hui",
};

function firstNameFrom(name: string) {
  const first = name.trim().split(/\s+/).filter(Boolean)[0];
  return first || "là";
}

export default async function TodayPage() {
  const actor = await requireAuthenticatedUser();
  const now = new Date();

  // Accueil composition maquette : modules secondaires hors surface (encaissements,
  // clients récents, historique, Plane/GitHub, tournée, tâches perso) — pas de requêtes.
  const [home, siteAlerts] = await Promise.all([
    loadDashboardHome(now, { includeSecondaryModules: false }),
    loadSiteMonitoringAlerts(now),
  ]);

  const longDate = formatLongDate(now);

  return (
    <PageEnter className="mx-auto flex max-w-[92rem] flex-col gap-4 sm:gap-5 lg:gap-6">
      <MotionGroup index={0} as="header">
        <PageHeader
          meta="VersaTech OS / Espace de travail"
          title={`Bonjour, ${firstNameFrom(actor.name)}`}
          description={`${longDate} · Les points à suivre aujourd'hui`}
          actions={
            <Link
              href="/clients"
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--night-deep)] px-4 py-2 text-meta font-semibold text-white shadow-[0_8px_20px_rgb(16_37_78/0.28)] transition-colors duration-hover hover:bg-[var(--night)]"
            >
              Voir les clients
              <span aria-hidden="true">↗</span>
            </Link>
          }
        />
      </MotionGroup>

      {/* Alerte réelle uniquement — SitesAlertsCard renvoie null si tout va bien. */}
      <SitesAlertsCard alerts={siteAlerts} title="Sites en alerte" />

      <MotionGroup index={1} className="grid gap-4 lg:grid-cols-[minmax(0,2.1fr)_minmax(0,1fr)] lg:gap-5">
        <HomeHero
          summary={home.summary}
          insight={home.insight}
          finance={home.finance}
          activeProjects={home.activeProjects}
          urgentFollowUps={home.urgentFollowUps}
        />
        <HomeCalendarCard items={home.upcomingAgenda} now={now} />
      </MotionGroup>

      <MotionGroup index={2}>
        <HomeKpis
          finance={home.finance}
          waitingQuotes={home.waitingQuotes}
          activeProjects={home.activeProjects}
          urgentFollowUps={home.urgentFollowUps}
        />
      </MotionGroup>

      <MotionGroup
        index={3}
        id="next"
        className="grid scroll-mt-6 gap-4 lg:grid-cols-[minmax(0,2.1fr)_minmax(0,1fr)] lg:gap-5"
      >
        <HomePriorityActions actions={home.priorityActions} />
        <HomeWatch
          urgentFollowUps={home.urgentFollowUps}
          waitingQuotes={home.waitingQuotes}
        />
      </MotionGroup>
    </PageEnter>
  );
}
