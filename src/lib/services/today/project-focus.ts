import type { CalendarItem } from "@/lib/calendar/types";
import { dueBucket, endOfToday, startOfToday, type DueBucket } from "@/lib/dates";
import type { Priority } from "./schema";

type ProjectTask = {
  id: string;
  title: string;
  dueAt: Date | null;
  priority: Priority;
  status: "TODO" | "IN_PROGRESS" | "DONE" | "CANCELED";
};

export type ProjectNextAction = {
  id: string;
  title: string;
  dueAt: string | null;
  priority: Priority;
  timing: DueBucket | "unscheduled";
};

const priorityOrder: Record<Priority, number> = {
  URGENT: 0, HIGH: 1, MEDIUM: 2, NORMAL: 3, LOW: 4,
};

export function compareProjectActions(left: ProjectNextAction, right: ProjectNextAction) {
  if (left.dueAt !== right.dueAt) {
    if (!left.dueAt) return 1;
    if (!right.dueAt) return -1;
    return left.dueAt.localeCompare(right.dueAt);
  }
  return priorityOrder[left.priority] - priorityOrder[right.priority] ||
    left.id.localeCompare(right.id);
}

export function nextProjectAction(tasks: readonly ProjectTask[], now: Date): ProjectNextAction | null {
  let next: ProjectNextAction | null = null;
  for (const task of tasks) {
    if (task.status !== "TODO" && task.status !== "IN_PROGRESS") continue;
    const candidate: ProjectNextAction = {
      id: task.id,
      title: task.title,
      dueAt: task.dueAt?.toISOString() ?? null,
      priority: task.priority,
      timing: task.dueAt ? dueBucket(task.dueAt, now) : "unscheduled",
    };
    if (!next || compareProjectActions(candidate, next) < 0) next = candidate;
  }
  return next;
}

type TodayAgendaItem = Pick<CalendarItem, "kind" | "entityId" | "eventType" | "startsAt" | "endsAt">;

export function countTodayAppointments(items: readonly TodayAgendaItem[], now: Date) {
  const dayStart = startOfToday(now).getTime();
  const dayEnd = endOfToday(now).getTime();
  return new Set(items.flatMap((item) => {
    if (item.kind !== "event" || item.eventType !== "MEETING") return [];
    const start = Date.parse(item.startsAt);
    const end = Date.parse(item.endsAt);
    return start <= dayEnd && (end > dayStart || (start === dayStart && end === dayStart))
      ? [item.entityId]
      : [];
  })).size;
}

export function pickUpcomingHomeAgenda<T extends TodayAgendaItem>(
  items: readonly T[], surfacedTaskIds: ReadonlySet<string>, now: Date, limit: number,
): T[] {
  return items.filter((item) =>
    item.kind !== "terrain_visit" &&
    !(item.kind === "task" && surfacedTaskIds.has(item.entityId)) &&
    Date.parse(item.endsAt) >= now.getTime(),
  ).sort((left, right) =>
    left.startsAt.localeCompare(right.startsAt) || left.entityId.localeCompare(right.entityId),
  ).slice(0, limit);
}
