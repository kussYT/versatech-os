import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { CALENDAR_EVENT_TYPE_LABELS } from "@/lib/crm/constants";
import { formatDate } from "@/lib/crm/form-data";
import {
  addCivilDays,
  formatTime,
  parisDateKey,
  parisParts,
  startOfToday,
  weekdayMondayIndex,
} from "@/lib/dates";
import type { DashboardAgendaItem } from "@/lib/queries/dashboard-home";
import { cn } from "@/lib/cn";

type HomeCalendarCardProps = {
  items: DashboardAgendaItem[];
  now?: Date;
};

const WEEKDAYS = ["L", "M", "M", "J", "V", "S", "D"] as const;
const MONTHS = [
  "Janvier",
  "Février",
  "Mars",
  "Avril",
  "Mai",
  "Juin",
  "Juillet",
  "Août",
  "Septembre",
  "Octobre",
  "Novembre",
  "Décembre",
] as const;
const WEEKDAY_LONG = [
  "Lundi",
  "Mardi",
  "Mercredi",
  "Jeudi",
  "Vendredi",
  "Samedi",
  "Dimanche",
] as const;

/** Affiche au plus 3 rendez-vous — contrat composition Aujourd'hui. */
const AGENDA_DISPLAY_LIMIT = 3;

function kindMeta(item: DashboardAgendaItem) {
  if (item.allDay) return "Journée";
  if (item.kind === "follow_up") return "Relance";
  if (item.kind === "task") return "Tâche";
  if (item.kind === "milestone") return "Jalons";
  if (item.kind === "project") return "Échéance";
  if (item.eventType && item.eventType !== "MEETING") {
    return CALENDAR_EVENT_TYPE_LABELS[item.eventType];
  }
  return "RDV";
}

function weekStrip(now: Date) {
  const parts = parisParts(now);
  const mondayIndex = weekdayMondayIndex(parts.year, parts.month, parts.day);
  const monday = addCivilDays(parts.year, parts.month, parts.day, -mondayIndex);
  return Array.from({ length: 7 }, (_, index) => {
    const day = addCivilDays(monday.year, monday.month, monday.day, index);
    return {
      label: WEEKDAYS[index],
      day: String(day.day).padStart(2, "0"),
      key: `${day.year}-${String(day.month).padStart(2, "0")}-${String(day.day).padStart(2, "0")}`,
      picked: day.year === parts.year && day.month === parts.month && day.day === parts.day,
    };
  });
}

export function HomeCalendarCard({ items, now = new Date() }: HomeCalendarCardProps) {
  const todayKey = parisDateKey(startOfToday(now));
  const parts = parisParts(now);
  const weekday = WEEKDAY_LONG[weekdayMondayIndex(parts.year, parts.month, parts.day)];
  // Agenda court = RDV / créneaux ; tâches → /taches (classification UX).
  const visible = items
    .filter((item) => item.kind !== "task")
    .slice(0, AGENDA_DISPLAY_LIMIT);
  const days = weekStrip(now);

  return (
    <section className="glass-card flex h-full flex-col p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <p className="text-[2.4rem] font-semibold tracking-[-0.06em] leading-none text-primary tabular-nums">
          {String(parts.day).padStart(2, "0")}
        </p>
        <div className="min-w-0 flex-1">
          <p className="text-body font-semibold text-foreground">{weekday}</p>
          <p className="text-meta text-muted">
            {MONTHS[parts.month - 1]} {parts.year}
          </p>
        </div>
        <span className="inline-flex size-8 items-center justify-center rounded-full border border-white bg-white/80 text-primary shadow-sm">
          <CalendarDays className="size-4" aria-hidden="true" />
        </span>
      </div>

      <div
        className="mt-3 grid grid-cols-7 gap-0.5 rounded-xl border border-white/80 bg-white/55 p-1.5 text-center"
        aria-hidden="true"
      >
        {days.map((day) => (
          <span
            key={day.key}
            className={cn(
              "rounded-lg px-0.5 py-1 text-[0.62rem] text-muted",
              day.picked && "bg-primary text-[#eaf2ff]",
            )}
          >
            {day.label}
            <b
              className={cn(
                "mt-0.5 block text-[0.72rem] font-semibold tabular-nums",
                day.picked ? "text-white" : "text-foreground",
              )}
            >
              {day.day}
            </b>
          </span>
        ))}
      </div>

      <div className="mt-3 flex items-center justify-between gap-3">
        <h2 className="text-section text-foreground">Agenda</h2>
        <Link
          href="/calendrier"
          className="text-meta font-medium text-primary hover:text-primary-hover"
        >
          Voir l&apos;agenda →
        </Link>
      </div>

      {visible.length === 0 ? (
        <div className="mt-4 flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-border/80 bg-white/40 px-3 py-8 text-center">
          <p className="text-body font-medium text-foreground">Aucun événement à venir</p>
          <p className="mt-1 text-meta text-muted">Les prochains rendez-vous apparaîtront ici.</p>
        </div>
      ) : (
        <ol className="mt-3 flex-1 space-y-2">
          {visible.map((item) => {
            const dayKey = parisDateKey(item.startsAt);
            const timeLabel = item.allDay
              ? dayKey === todayKey
                ? "Journée"
                : formatDate(item.startsAt)
              : formatTime(item.startsAt);
            const subtitle =
              item.company?.name ??
              item.project?.name ??
              kindMeta(item);

            return (
              <li key={`${item.kind}-${item.id}`}>
                <Link
                  href={item.href ?? "/calendrier"}
                  className="vos-row-hover grid grid-cols-[2.6rem_3px_minmax(0,1fr)] items-center gap-2 rounded-[0.85rem] border border-white/70 bg-white/55 px-2 py-1.5"
                >
                  <p className="text-right text-[0.68rem] font-semibold tabular-nums text-foreground">
                    {timeLabel}
                  </p>
                  <span
                    className="h-6 rounded-sm bg-primary/80"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-[0.78rem] font-semibold leading-tight text-foreground">
                      {item.title}
                    </p>
                    <p className="mt-0.5 truncate text-[0.65rem] text-muted">{subtitle}</p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
