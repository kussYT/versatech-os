import { dueBucket, parisDateKey, type DueBucket } from "@/lib/dates";
import type { GitHubHomeStatus, GitHubHomeSummary } from "@/lib/dashboard/github-home";
import type { GitHubCiState } from "@/lib/integrations/github-pulls";
import type { PlaneBoardStatus } from "@/lib/integrations/plane-tickets";
import { countTodayAppointments } from "@/lib/services/today/project-focus";
import { isMonitoredPortfolioStatus, type WebsitePortfolio } from "@/lib/website/portfolio";
import type { VosCockpitHost, VosCockpitStorage } from "./host-storage";

export const VOS_COCKPIT_TIMEZONE = "Europe/Paris" as const;

export const COCKPIT_APPOINTMENT_LIMIT = 10;
export const COCKPIT_TASK_LIMIT = 8;
export const COCKPIT_PLANE_LIMIT = 8;
export const COCKPIT_SITE_ALERT_LIMIT = 10;

const PRIORITY_RANK = { URGENT: 0, HIGH: 1, MEDIUM: 2, NORMAL: 3, LOW: 4 } as const;
export type CockpitPriority = keyof typeof PRIORITY_RANK;

/** Une tâche entre au cockpit si elle est perso, prioritaire ou échue aujourd'hui (Paris) ou avant. */
export const COCKPIT_PRIORITIES = ["HIGH", "URGENT"] as const satisfies readonly CockpitPriority[];

export type CockpitRef = { id: string; name: string };

export type CockpitEventRow = {
  id: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  allDay: boolean;
  company: CockpitRef | null;
  project: CockpitRef | null;
};

export type CockpitTaskRow = {
  id: string;
  title: string;
  status: "TODO" | "IN_PROGRESS" | "DONE" | "CANCELED";
  priority: CockpitPriority;
  dueAt: Date | null;
  assignedToId: string | null;
  project: CockpitRef | null;
};

export type CockpitPlaneTicketRow = {
  key: string;
  title: string;
  url: string;
  status: PlaneBoardStatus;
  priority: string;
  pullRequest: { number: number; url: string; draft: boolean } | null;
  linkedProject: CockpitRef | null;
};

export type CockpitPlaneSource =
  | { state: "unconfigured" }
  | { state: "error" }
  | { state: "ok"; tickets: readonly CockpitPlaneTicketRow[]; pullRequestsWarning: string | null };

export type CockpitSiteAlertKind = "no_status" | "live_without_maintenance";

export type CockpitSiteAlertRow = {
  companyId: string;
  companyName: string;
  kind: CockpitSiteAlertKind;
  project: CockpitRef | null;
};

/** Agrégat monitoring HTTP/SSL (VTOS-14) pour le HUD widget : sites monitorés du périmètre. */
export type CockpitSitesMonitoring = {
  total: number;
  up: number;
  down: number;
  unknown: number;
  alerts: { total: number; down: number; ssl: number };
};

export type CockpitSource = {
  appointments: readonly CockpitEventRow[];
  tasks: { rows: readonly CockpitTaskRow[]; actorId: string | null };
  plane: CockpitPlaneSource;
  github: GitHubHomeSummary;
  siteAlerts: readonly CockpitSiteAlertRow[];
  sites: CockpitSitesMonitoring;
  storage: VosCockpitStorage | null;
  /** RAM + charge 1 min du hôte d'application (indépendant de `storage`). */
  host: VosCockpitHost;
};

export type VosCockpitAppointment = {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  allDay: boolean;
  company: CockpitRef | null;
  project: CockpitRef | null;
};

export type VosCockpitTask = {
  id: string;
  title: string;
  status: "TODO" | "IN_PROGRESS";
  priority: CockpitPriority;
  dueAt: string | null;
  timing: DueBucket | "unscheduled";
  /** Vrai seulement pour une session : un jeton n'a pas d'utilisateur. */
  mine: boolean;
  project: CockpitRef | null;
};

export type VosCockpitPlaneTicket = {
  key: string;
  title: string;
  url: string;
  status: PlaneBoardStatus;
  priority: string;
  pullRequest: { number: number; url: string; draft: boolean } | null;
  project: CockpitRef | null;
};

export type VosCockpitSiteAlert = {
  companyId: string;
  companyName: string;
  kind: CockpitSiteAlertKind;
  message: string;
  project: CockpitRef | null;
};

export type VosCockpit = {
  generatedAt: string;
  civilDate: string;
  timezone: typeof VOS_COCKPIT_TIMEZONE;
  /** Rendez-vous réels (MEETING) du jour civil. Les visites terrain n'y entrent pas. */
  appointments: { count: number; items: VosCockpitAppointment[] };
  tasks: { total: number; items: VosCockpitTask[] };
  plane: {
    state: "ok" | "unconfigured" | "error";
    total: number;
    items: VosCockpitPlaneTicket[];
    warning: string | null;
  };
  github: {
    status: GitHubHomeStatus;
    repositoryCount: number;
    failedRepositoryCount: number;
    openPullRequests: number;
    ci: GitHubCiState;
  };
  siteAlerts: { total: number; items: VosCockpitSiteAlert[] };
  /** Supervision HTTP/SSL des sites monitorés (IN_DEVELOPMENT / LIVE / MAINTENANCE) du périmètre. */
  sites: CockpitSitesMonitoring;
  /** Espace disque du hôte d'application (`fs.statfs`), ou null si indisponible. */
  storage: VosCockpitStorage | null;
  /** RAM et charge CPU 1 min du hôte (valeurs locales, jamais de secret). */
  host: VosCockpitHost;
};

export const EMPTY_HOST: VosCockpitHost = { memory: null, load: null };

const SITE_ALERT_MESSAGES: Record<CockpitSiteAlertKind, string> = {
  no_status: "Site sans statut dérivable : projet ou URL à qualifier.",
  live_without_maintenance: "Site en ligne sans contrat de maintenance actif.",
};

function projectInScope(
  project: { id: string } | null,
  projectIds: readonly string[] | null,
): boolean {
  if (projectIds === null) return true;
  return project !== null && projectIds.includes(project.id);
}

/**
 * Alertes dérivées de « État des sites » (VTOS-6) : aucune règle de statut ici.
 * `projectIds` limite aux sites dont le projet est dans le périmètre d'un jeton.
 */
export function siteAlertsFromPortfolio(
  portfolio: WebsitePortfolio,
  projectIds: readonly string[] | null,
): CockpitSiteAlertRow[] {
  const ref = (project: { id: string; name: string } | null) =>
    project ? { id: project.id, name: project.name } : null;

  return [
    ...portfolio.unresolved
      .filter((row) => projectInScope(row.project, projectIds))
      .map((row) => ({
        companyId: row.companyId,
        companyName: row.companyName,
        kind: "no_status" as const,
        project: ref(row.project),
      })),
    ...portfolio.rows
      .filter((row) => row.status === "LIVE" && projectInScope(row.project, projectIds))
      .map((row) => ({
        companyId: row.companyId,
        companyName: row.companyName,
        kind: "live_without_maintenance" as const,
        project: ref(row.project),
      })),
  ];
}

export const EMPTY_SITES_MONITORING: CockpitSitesMonitoring = {
  total: 0,
  up: 0,
  down: 0,
  unknown: 0,
  alerts: { total: 0, down: 0, ssl: 0 },
};

/**
 * Compteurs HUD depuis le portfolio (VTOS-14) : IN_DEVELOPMENT / LIVE / MAINTENANCE du périmètre
 * (URL requise côté portfolio pour que `monitoring` existe).
 * Réutilise `monitoring` / `monitoringAlerts` déjà calculés — aucune sonde HTTP ici.
 */
export function siteMonitoringFromPortfolio(
  portfolio: WebsitePortfolio,
  projectIds: readonly string[] | null,
): CockpitSitesMonitoring {
  if (projectIds?.length === 0) return EMPTY_SITES_MONITORING;

  const rows = portfolio.rows.filter(
    (row) =>
      isMonitoredPortfolioStatus(row.status) &&
      row.url != null &&
      projectInScope(row.project, projectIds),
  );

  let up = 0;
  let down = 0;
  let unknown = 0;
  for (const row of rows) {
    const availability = row.monitoring?.availability;
    if (availability === "UP") up += 1;
    else if (availability === "DOWN") down += 1;
    else unknown += 1;
  }

  const companyIds = new Set(rows.map((row) => row.companyId));
  let alertDown = 0;
  let alertSsl = 0;
  for (const alert of portfolio.monitoringAlerts) {
    if (!companyIds.has(alert.companyId)) continue;
    if (alert.kind === "down") alertDown += 1;
    else if (alert.kind === "ssl") alertSsl += 1;
  }

  return {
    total: rows.length,
    up,
    down,
    unknown,
    alerts: { total: alertDown + alertSsl, down: alertDown, ssl: alertSsl },
  };
}

function isOpen(status: CockpitTaskRow["status"]): status is "TODO" | "IN_PROGRESS" {
  return status === "TODO" || status === "IN_PROGRESS";
}

/** Prédicat unique : le chargeur SQL l'élargit, jamais ne le contredit. */
export function isCockpitTask(task: CockpitTaskRow, actorId: string | null, now: Date): boolean {
  if (!isOpen(task.status)) return false;
  if (actorId && task.assignedToId === actorId) return true;
  if ((COCKPIT_PRIORITIES as readonly string[]).includes(task.priority)) return true;
  return task.dueAt !== null && dueBucket(task.dueAt, now) !== "upcoming";
}

const TIMING_RANK: Record<VosCockpitTask["timing"], number> = {
  overdue: 0,
  today: 1,
  upcoming: 2,
  unscheduled: 3,
};

export function buildCockpitTasks(
  rows: readonly CockpitTaskRow[],
  actorId: string | null,
  now: Date,
): VosCockpit["tasks"] {
  const selected: VosCockpitTask[] = rows
    .filter((row) => isCockpitTask(row, actorId, now))
    .map((row) => ({
      id: row.id,
      title: row.title,
      status: row.status as "TODO" | "IN_PROGRESS",
      priority: row.priority,
      dueAt: row.dueAt?.toISOString() ?? null,
      timing: row.dueAt ? dueBucket(row.dueAt, now) : ("unscheduled" as const),
      mine: actorId !== null && row.assignedToId === actorId,
      project: row.project ? { id: row.project.id, name: row.project.name } : null,
    }));

  selected.sort(
    (left, right) =>
      TIMING_RANK[left.timing] - TIMING_RANK[right.timing] ||
      PRIORITY_RANK[left.priority] - PRIORITY_RANK[right.priority] ||
      (left.dueAt ?? "9999").localeCompare(right.dueAt ?? "9999") ||
      left.id.localeCompare(right.id),
  );

  return { total: selected.length, items: selected.slice(0, COCKPIT_TASK_LIMIT) };
}

export function buildCockpitAppointments(
  events: readonly CockpitEventRow[],
  now: Date,
): VosCockpit["appointments"] {
  const today = events
    .filter(
      (event) =>
        countTodayAppointments(
          [
            {
              kind: "event",
              entityId: event.id,
              eventType: "MEETING",
              startsAt: event.startsAt.toISOString(),
              endsAt: event.endsAt.toISOString(),
            },
          ],
          now,
        ) === 1,
    )
    .sort(
      (left, right) =>
        left.startsAt.getTime() - right.startsAt.getTime() || left.id.localeCompare(right.id),
    );

  return {
    count: today.length,
    items: today.slice(0, COCKPIT_APPOINTMENT_LIMIT).map((event) => ({
      id: event.id,
      title: event.title,
      startsAt: event.startsAt.toISOString(),
      endsAt: event.endsAt.toISOString(),
      allDay: event.allDay,
      company: event.company ? { id: event.company.id, name: event.company.name } : null,
      project: event.project ? { id: event.project.id, name: event.project.name } : null,
    })),
  };
}

function buildCockpitPlane(source: CockpitPlaneSource): VosCockpit["plane"] {
  if (source.state !== "ok") {
    return { state: source.state, total: 0, items: [], warning: null };
  }
  return {
    state: "ok",
    total: source.tickets.length,
    items: source.tickets.slice(0, COCKPIT_PLANE_LIMIT).map((ticket) => ({
      key: ticket.key,
      title: ticket.title,
      url: ticket.url,
      status: ticket.status,
      priority: ticket.priority,
      pullRequest: ticket.pullRequest
        ? {
            number: ticket.pullRequest.number,
            url: ticket.pullRequest.url,
            draft: ticket.pullRequest.draft,
          }
        : null,
      project: ticket.linkedProject
        ? { id: ticket.linkedProject.id, name: ticket.linkedProject.name }
        : null,
    })),
    warning: source.pullRequestsWarning,
  };
}

export function toVosCockpit(source: CockpitSource, now: Date): VosCockpit {
  return {
    generatedAt: now.toISOString(),
    civilDate: parisDateKey(now),
    timezone: VOS_COCKPIT_TIMEZONE,
    appointments: buildCockpitAppointments(source.appointments, now),
    tasks: buildCockpitTasks(source.tasks.rows, source.tasks.actorId, now),
    plane: buildCockpitPlane(source.plane),
    github: {
      status: source.github.status,
      repositoryCount: source.github.repositoryCount,
      failedRepositoryCount: source.github.failedRepositoryCount,
      openPullRequests: source.github.openPullRequests,
      ci: source.github.ci,
    },
    siteAlerts: {
      total: source.siteAlerts.length,
      items: source.siteAlerts.slice(0, COCKPIT_SITE_ALERT_LIMIT).map((alert) => ({
        companyId: alert.companyId,
        companyName: alert.companyName,
        kind: alert.kind,
        message: SITE_ALERT_MESSAGES[alert.kind],
        project: alert.project ? { id: alert.project.id, name: alert.project.name } : null,
      })),
    },
    sites: source.sites,
    storage: source.storage,
    host: source.host,
  };
}
