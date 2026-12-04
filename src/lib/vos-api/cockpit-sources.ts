import "server-only";

import { endOfToday, startOfToday } from "@/lib/dates";
import { prisma } from "@/lib/db/prisma";
import {
  EMPTY_GITHUB_HOME,
  ERROR_GITHUB_HOME,
  summarizeGitHubHome,
  type GitHubHomeSummary,
} from "@/lib/dashboard/github-home";
import { logServerError } from "@/lib/observability/log-error";
import { loadGitHubOverviewData } from "@/lib/queries/github";
import { loadPlaneTicketsData } from "@/lib/queries/plane";
import { loadWebsitePortfolioData } from "@/lib/queries/websites";
import {
  COCKPIT_PRIORITIES,
  siteAlertsFromPortfolio,
  type CockpitEventRow,
  type CockpitPlaneSource,
  type CockpitSiteAlertRow,
  type CockpitSource,
  type CockpitTaskRow,
} from "./cockpit-view";

/** `projectIds` est null pour une session navigateur : pas de filtre par projet. */
export type CockpitScope = { actorId: string | null; projectIds: readonly string[] | null };

export type CockpitSources = {
  appointments(scope: CockpitScope, now: Date): Promise<readonly CockpitEventRow[]>;
  tasks(scope: CockpitScope, now: Date): Promise<readonly CockpitTaskRow[]>;
  plane(scope: CockpitScope): Promise<CockpitPlaneSource>;
  github(scope: CockpitScope): Promise<GitHubHomeSummary>;
  siteAlerts(scope: CockpitScope, now: Date): Promise<readonly CockpitSiteAlertRow[]>;
};

const EXTERNAL_TIMEOUT_MS = 6_000;
const TASK_TAKE = 200;
const OPEN_TASKS = ["TODO", "IN_PROGRESS"] as const;

function projectFilter(scope: CockpitScope) {
  return scope.projectIds ? { projectId: { in: [...scope.projectIds] } } : {};
}

async function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Délai dépassé")), EXTERNAL_TIMEOUT_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export const defaultCockpitSources: CockpitSources = {
  async appointments(scope, now) {
    if (scope.projectIds?.length === 0) return [];
    return prisma.calendarEvent.findMany({
      where: {
        type: "MEETING",
        startsAt: { lte: endOfToday(now) },
        endsAt: { gte: startOfToday(now) },
        OR: [{ syncStatus: null }, { syncStatus: { not: "remote_deleted" } }],
        ...projectFilter(scope),
      },
      select: {
        id: true,
        title: true,
        startsAt: true,
        endsAt: true,
        allDay: true,
        company: { select: { id: true, name: true } },
        project: { select: { id: true, name: true } },
      },
    });
  },

  async tasks(scope, now) {
    if (scope.projectIds?.length === 0) return [];
    return prisma.task.findMany({
      where: {
        status: { in: [...OPEN_TASKS] },
        ...projectFilter(scope),
        OR: [
          ...(scope.actorId ? [{ assignedToId: scope.actorId }] : []),
          { priority: { in: [...COCKPIT_PRIORITIES] } },
          { dueAt: { lte: endOfToday(now) } },
        ],
      },
      orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { priority: "desc" }, { id: "asc" }],
      take: TASK_TAKE,
      select: {
        id: true,
        title: true,
        status: true,
        priority: true,
        dueAt: true,
        assignedToId: true,
        project: { select: { id: true, name: true } },
      },
    });
  },

  async plane(scope) {
    if (scope.projectIds?.length === 0) return { state: "ok", tickets: [], pullRequestsWarning: null };
    try {
      const result = await withTimeout(loadPlaneTicketsData());
      if (result.state !== "ok") {
        return result.state === "unconfigured" ? { state: "unconfigured" } : { state: "error" };
      }
      const allowed = scope.projectIds ? new Set(scope.projectIds) : null;
      return {
        state: "ok",
        pullRequestsWarning: result.pullRequestsWarning,
        tickets: result.tickets.filter(
          (ticket) => allowed === null || (ticket.linkedProject && allowed.has(ticket.linkedProject.id)),
        ),
      };
    } catch (error) {
      logServerError("vos-api.cockpit.plane", error);
      return { state: "error" };
    }
  },

  async github(scope) {
    if (scope.projectIds?.length === 0) return EMPTY_GITHUB_HOME;
    try {
      const overview = await withTimeout(loadGitHubOverviewData());
      const allowed = scope.projectIds ? new Set(scope.projectIds) : null;
      return summarizeGitHubHome({
        ...overview,
        items: overview.items.filter((item) => allowed === null || allowed.has(item.project.id)),
      });
    } catch (error) {
      logServerError("vos-api.cockpit.github", error);
      return ERROR_GITHUB_HOME;
    }
  },

  async siteAlerts(scope, now) {
    if (scope.projectIds?.length === 0) return [];
    return siteAlertsFromPortfolio(await loadWebsitePortfolioData(now), scope.projectIds);
  },
};

export async function loadCockpitSource(
  scope: CockpitScope,
  now: Date,
  sources: CockpitSources = defaultCockpitSources,
): Promise<CockpitSource> {
  const [appointments, tasks, plane, github, siteAlerts] = await Promise.all([
    sources.appointments(scope, now),
    sources.tasks(scope, now),
    sources.plane(scope),
    sources.github(scope),
    sources.siteAlerts(scope, now),
  ]);
  return { appointments, tasks: { rows: tasks, actorId: scope.actorId }, plane, github, siteAlerts };
}
