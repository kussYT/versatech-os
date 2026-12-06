import Link from "next/link";
import type { DailyInsight } from "@/lib/dashboard/insight";
import type {
  DashboardActiveProjects,
  DashboardSummary,
  DashboardUrgentFollowUps,
} from "@/lib/queries/dashboard-home";

type HomeHeroProps = {
  summary: DashboardSummary;
  insight: DailyInsight;
  activeProjects: DashboardActiveProjects;
  urgentFollowUps: DashboardUrgentFollowUps;
};

function priorityCopy(insight: DailyInsight, summary: DashboardSummary) {
  const parts: string[] = [];
  if (summary.quotesToFollowCount > 0) {
    parts.push(
      `${summary.quotesToFollowCount} devis à relancer`,
    );
  }
  if (summary.priorityActionCount > 0) {
    parts.push(
      `${summary.priorityActionCount} action${summary.priorityActionCount === 1 ? "" : "s"} prioritaire${summary.priorityActionCount === 1 ? "" : "s"}`,
    );
  }
  if (summary.agendaCount > 0) {
    parts.push(
      `${summary.agendaCount} rendez-vous aujourd'hui`,
    );
  }

  const detail =
    parts.length > 0
      ? `${parts.join(" · ")}. Retrouve ici les prochaines actions utiles.`
      : "Rien d'urgent pour le moment — les prochaines actions utiles apparaîtront ici.";

  return {
    headline:
      insight.tone === "calm"
        ? "Journée claire pour VersaTech."
        : insight.tone === "urgent"
          ? "Priorité aux relances du jour."
          : "Une journée utile pour VersaTech.",
    detail,
  };
}

export function HomeHero({
  summary,
  insight,
  activeProjects,
  urgentFollowUps,
}: HomeHeroProps) {
  const copy = priorityCopy(insight, summary);
  const followUpsDue = urgentFollowUps.count + urgentFollowUps.todayCount;

  return (
    <section className="vos-home-hero relative overflow-hidden p-5 sm:p-6 lg:min-h-[18.5rem] lg:p-7">
      <div
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(116deg,transparent_40%,rgb(239_247_255/0.06)_75%,transparent_100%)]"
        aria-hidden="true"
      />

      <div className="relative flex h-full flex-col justify-between gap-6">
        <div className="max-w-xl">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/15 px-2.5 py-1 text-[0.68rem] font-semibold tracking-wide text-white/95">
            <span className="size-1.5 rounded-full bg-cyan" aria-hidden="true" />
            Priorités du jour
          </span>
          <h2 className="mt-3 text-[1.65rem] leading-[1.08] font-semibold tracking-[-0.04em] text-white sm:text-[1.95rem] lg:text-[2.1rem]">
            {copy.headline}
          </h2>
          <p className="mt-2 max-w-[38ch] text-meta text-[#e3edff] sm:text-body">
            {insight.message} {copy.detail}
          </p>

          <div className="mt-5 flex flex-wrap gap-x-5 gap-y-3">
            <div className="border-r border-white/25 pr-5 last:border-0 last:pr-0">
              <p className="text-[1.15rem] font-semibold tabular-nums leading-none">
                {activeProjects.count}
              </p>
              <p className="mt-1 text-[0.68rem] text-[#d8e7ff]">Projets actifs</p>
            </div>
            <div className="border-r border-white/25 pr-5 last:border-0 last:pr-0">
              <p className="text-[1.15rem] font-semibold tabular-nums leading-none">
                {summary.agendaCount}
              </p>
              <p className="mt-1 text-[0.68rem] text-[#d8e7ff]">RDV du jour</p>
            </div>
            <div>
              <p className="text-[1.15rem] font-semibold tabular-nums leading-none">
                {followUpsDue}
              </p>
              <p className="mt-1 text-[0.68rem] text-[#d8e7ff]">Relances à faire</p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="#next"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#f7fbff] px-3.5 py-2 text-meta font-semibold text-[#122951] transition-opacity duration-hover hover:opacity-90"
          >
            Voir les priorités
            <span aria-hidden="true">↗</span>
          </Link>
          <Link
            href="/analytics"
            className="inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-white/10 px-3.5 py-2 text-meta font-semibold text-white transition-colors duration-hover hover:bg-white/15"
          >
            Analytique
          </Link>
        </div>
      </div>
    </section>
  );
}
