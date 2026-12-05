/**
 * Forme minimale de `GET /api/v1/cockpit` dont les widgets ont besoin.
 * Volontairement structurelle : aucun import de `src/` (ADR-016), aucun Prisma.
 * `VosCockpit` (src/lib/vos-api/cockpit-view.ts) reste assignable à ce type.
 */
export type WidgetRef = { id: string; name: string };

export type WidgetTiming = "overdue" | "today" | "upcoming" | "unscheduled";

export type WidgetAppointment = {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  allDay: boolean;
  company: WidgetRef | null;
  project: WidgetRef | null;
};

export type WidgetTask = {
  id: string;
  title: string;
  priority: string;
  dueAt: string | null;
  timing: WidgetTiming;
  project: WidgetRef | null;
};

export type WidgetSitesMonitoring = {
  total: number;
  up: number;
  down: number;
  unknown: number;
  alerts: { total: number; down: number; ssl: number };
};

export type WidgetStorage = {
  freeGiB: number;
  totalGiB: number;
  usedRatio: number;
};

export type WidgetHostMemory = {
  freeGiB: number;
  totalGiB: number;
  usedRatio: number;
};

export type WidgetHostLoad = {
  load1: number;
  cores: number;
  loadRatio: number;
};

export type WidgetHost = {
  memory: WidgetHostMemory | null;
  load: WidgetHostLoad | null;
};

export type WidgetCockpit = {
  generatedAt: string;
  civilDate: string;
  timezone: string;
  appointments: { count: number; items: WidgetAppointment[] };
  tasks: { total: number; items: WidgetTask[] };
  plane: { state: string; total: number };
  github: { status: string; openPullRequests: number; ci: string };
  siteAlerts: { total: number };
  /** Supervision HTTP/SSL (LIVE / MAINTENANCE). Absente sur anciennes réponses : défauts à zéro. */
  sites: WidgetSitesMonitoring;
  /** Disque du hôte d'application, ou null si indisponible. */
  storage: WidgetStorage | null;
  /** RAM + charge 1 min ; absents sur anciennes réponses → nulls. */
  host: WidgetHost;
};

export const WIDGET_SIZES = ["compact", "medium", "large"] as const;
export type WidgetSize = (typeof WIDGET_SIZES)[number];

export function parseWidgetSize(value: string | null | undefined, fallback: WidgetSize = "medium"): WidgetSize {
  return (WIDGET_SIZES as readonly string[]).includes(value ?? "") ? (value as WidgetSize) : fallback;
}

/**
 * `session` : PWA, cookie du navigateur, aucun jeton côté client.
 * `token`   : provider natif, jeton Bearer `cockpit.read` lu dans le Credential Manager.
 */
export type WidgetAuthMode = "session" | "token";
