import Link from "next/link";
import type {
  DashboardUrgentFollowUps,
  DashboardWaitingQuotes,
} from "@/lib/queries/dashboard-home";

type HomeWatchProps = {
  urgentFollowUps: DashboardUrgentFollowUps;
  waitingQuotes: DashboardWaitingQuotes;
};

type WatchItem = {
  id: string;
  title: string;
  detail: string;
  href: string;
};

/** Au plus 2 points à surveiller — agrégats réels, pas de doublon avec la liste d'actions. */
const WATCH_LIMIT = 2;

function buildWatchItems(
  urgentFollowUps: DashboardUrgentFollowUps,
  waitingQuotes: DashboardWaitingQuotes,
): WatchItem[] {
  const items: WatchItem[] = [];

  const followUpsDue = urgentFollowUps.count + urgentFollowUps.todayCount;
  if (followUpsDue > 0) {
    const overduePart =
      urgentFollowUps.count > 0
        ? `${urgentFollowUps.count} en retard`
        : null;
    const todayPart =
      urgentFollowUps.todayCount > 0
        ? `${urgentFollowUps.todayCount} aujourd'hui`
        : null;
    items.push({
      id: "follow-ups",
      title: "Relances client",
      detail: [overduePart, todayPart].filter(Boolean).join(" · ") || `${followUpsDue} à faire`,
      href: "/relances",
    });
  }

  if (waitingQuotes.count > 0) {
    items.push({
      id: "waiting-quotes",
      title: "Validations attendues",
      detail: `${waitingQuotes.count} devis en attente`,
      href: "/devis",
    });
  }

  if (
    items.length < WATCH_LIMIT &&
    urgentFollowUps.paymentHint &&
    urgentFollowUps.paymentHint.overdueCount > 0
  ) {
    items.push({
      id: "payments",
      title: "Paiements en retard",
      detail: `${urgentFollowUps.paymentHint.overdueCount} échéance${urgentFollowUps.paymentHint.overdueCount === 1 ? "" : "s"}`,
      href: "/finances",
    });
  }

  return items.slice(0, WATCH_LIMIT);
}

export function HomeWatch({ urgentFollowUps, waitingQuotes }: HomeWatchProps) {
  const items = buildWatchItems(urgentFollowUps, waitingQuotes);

  return (
    <section className="glass-card flex h-full flex-col p-4 sm:p-5">
      <h2 className="text-section text-foreground">À surveiller</h2>
      <p className="mt-1 text-meta text-muted">Points à vérifier avant de clôturer</p>

      {items.length === 0 ? (
        <div className="mt-6 flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-border/80 bg-white/40 px-3 py-8 text-center">
          <p className="text-body font-medium text-foreground">Rien à surveiller</p>
          <p className="mt-1 text-meta text-muted">Pas d&apos;alerte active pour le moment.</p>
        </div>
      ) : (
        <ul className="mt-3 flex-1">
          {items.map((item) => (
            <li
              key={item.id}
              className="vos-row-hover flex items-center justify-between gap-3 border-t border-[#849eba]/30 py-2.5 first:border-t-0"
            >
              <Link
                href={item.href}
                className="min-w-0 text-meta font-semibold text-foreground hover:text-primary"
              >
                {item.title}
              </Link>
              <span className="shrink-0 text-meta text-muted">{item.detail}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
