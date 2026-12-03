import "server-only";

import { endOfToday, startOfToday } from "@/lib/dates";
import { prisma } from "@/lib/db/prisma";
import { IN_PROGRESS_PROJECT_STATUSES } from "@/lib/projects/principal";
import { countTodayAppointments, nextProjectAction } from "@/lib/services/today/project-focus";
import type { VosTodaySource } from "./today-view";

const OPEN_TASKS = ["TODO", "IN_PROGRESS"] as const;

/**
 * Aujourd'hui limité aux projets du jeton.
 * Un rendez-vous sans projectId, ou rattaché à un autre projet, ne compte pas.
 * Les visites terrain ne sont pas des événements MEETING : elles restent hors compteur.
 */
export async function loadScopedToday(
  projectIds: readonly string[],
  now: Date,
): Promise<VosTodaySource> {
  if (projectIds.length === 0) {
    return { generatedAt: now.toISOString(), appointments: 0, activeProjects: [] };
  }

  const dayStart = startOfToday(now);
  const dayEnd = endOfToday(now);
  const [projects, events] = await Promise.all([
    prisma.project.findMany({
      where: {
        id: { in: [...projectIds] },
        status: { in: [...IN_PROGRESS_PROJECT_STATUSES] },
      },
      select: {
        id: true,
        name: true,
        status: true,
        company: { select: { id: true, name: true } },
        tasks: {
          where: { status: { in: [...OPEN_TASKS] } },
          select: { id: true, title: true, status: true, dueAt: true, priority: true },
        },
      },
    }),
    prisma.calendarEvent.findMany({
      where: {
        type: "MEETING",
        projectId: { in: [...projectIds] },
        startsAt: { lte: dayEnd },
        endsAt: { gte: dayStart },
        OR: [{ syncStatus: null }, { syncStatus: { not: "remote_deleted" } }],
      },
      select: { id: true, startsAt: true, endsAt: true },
    }),
  ]);

  const activeProjects = projects
    .map((project) => ({
      id: project.id,
      name: project.name,
      status: project.status,
      company: project.company,
      nextAction: nextProjectAction(project.tasks, now),
    }))
    .sort((left, right) => left.id.localeCompare(right.id));

  const appointments = countTodayAppointments(
    events.map((event) => ({
      kind: "event" as const,
      entityId: event.id,
      eventType: "MEETING" as const,
      startsAt: event.startsAt.toISOString(),
      endsAt: event.endsAt.toISOString(),
    })),
    now,
  );

  return { generatedAt: now.toISOString(), appointments, activeProjects };
}
