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

export type WidgetCockpit = {
  generatedAt: string;
  civilDate: string;
  timezone: string;
  appointments: { count: number; items: WidgetAppointment[] };
  tasks: { total: number; items: WidgetTask[] };
  plane: { state: string; total: number };
  github: { status: string; openPullRequests: number; ci: string };
  siteAlerts: { total: number };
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
