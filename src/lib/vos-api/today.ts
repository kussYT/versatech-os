import "server-only";

import type { SessionUser } from "@/lib/auth/types";
import { loadDashboardHomeData } from "@/lib/queries/dashboard-home";
import { authorizeVosActor, type ApiGrant } from "./access";
import { fromService, vosSuccess, type VosResult } from "./http";
import { loadScopedToday } from "./today-scope";
import { toVosToday, type VosToday } from "./today-view";

/**
 * Lecture « Aujourd'hui ».
 * `appointments` reprend `summary.agendaCount` (countTodayAppointments) :
 * seuls les événements MEETING du jour civil Europe/Paris comptent.
 * `nextAction` reprend la prochaine tâche ouverte de chaque projet actif.
 * L'instant est celui du serveur : le client ne choisit pas le jour.
 */
export async function readTodayForApi(input: {
  actor: SessionUser | null;
  grant?: ApiGrant | null;
  now?: Date;
}): Promise<VosResult<VosToday>> {
  const auth = authorizeVosActor(input.actor, "today.read", input.grant);
  if (!auth.ok) {
    return fromService(auth);
  }

  const now = input.now ?? new Date();
  if (auth.data.kind === "integration") {
    return vosSuccess(toVosToday(await loadScopedToday(auth.data.grant.projectIds, now), now));
  }

  const home = await loadDashboardHomeData(now);
  return vosSuccess(
    toVosToday(
      {
        generatedAt: home.generatedAt,
        appointments: home.summary.agendaCount,
        activeProjects: home.activeProjectsList.map((project) => ({
          id: project.id,
          name: project.name,
          status: project.status,
          company: { id: project.company.id, name: project.company.name },
          nextAction: project.nextAction,
        })),
      },
      now,
    ),
  );
}
