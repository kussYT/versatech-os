import { WIDGET_PATHS, loginPathForWidget, projectPath } from "./links";
import { formatCivilDate, formatParisTime } from "./paris-time";
import type { WidgetState } from "./state";
import { tokenExpiry } from "./token-expiry";
import type { WidgetAppointment, WidgetAuthMode, WidgetCockpit, WidgetSize, WidgetTask, WidgetTiming } from "./types";

/** Lignes affichées par format (ADR-016 §5). L'ordre du serveur fait foi : on tronque, on ne reclasse pas. */
export const SIZE_LIMITS = {
  compact: { appointments: 0, tasks: 0 },
  medium: { appointments: 2, tasks: 3 },
  large: { appointments: 4, tasks: 6 },
} as const satisfies Record<WidgetSize, { appointments: number; tasks: number }>;

export type WidgetTone = "neutral" | "info" | "warning" | "danger";

export type WidgetRow = {
  id: string;
  title: string;
  subtitle: string | null;
  badge: { label: string; tone: WidgetTone } | null;
  /** Chemin Versatech OS ; l'appelant le résout avec `deepLink(baseUrl, path)`. */
  path: string;
};

export type WidgetShortcut = { label: string; path: string };

export type WidgetBoard = {
  size: WidgetSize;
  dateLabel: string | null;
  dataTime: string | null;
  counts: { appointments: number; tasks: number };
  nextAction: WidgetRow | null;
  appointments: WidgetRow[];
  tasks: WidgetRow[];
  /** Lignes d'état Plane / GitHub / sites, Large seulement. */
  footer: string[];
  shortcuts: WidgetShortcut[];
  headerPath: string;
};

export type WidgetBanner = { tone: WidgetTone; text: string };

export type WidgetView =
  | {
      kind: "message";
      tone: WidgetTone;
      title: string;
      detail: string | null;
      action: WidgetShortcut | null;
      canRefresh: boolean;
    }
  | { kind: "board"; board: WidgetBoard; banner: WidgetBanner | null; canRefresh: boolean };

const TIMING_BADGE: Record<WidgetTiming, { label: string; tone: WidgetTone }> = {
  overdue: { label: "En retard", tone: "danger" },
  today: { label: "Aujourd'hui", tone: "warning" },
  upcoming: { label: "À venir", tone: "neutral" },
  unscheduled: { label: "Sans échéance", tone: "neutral" },
};

const CI_LABEL: Record<string, string> = {
  success: "CI verte",
  failure: "CI en échec",
  pending: "CI en cours",
};

function plural(count: number, one: string, many: string) {
  return `${count} ${count > 1 ? many : one}`;
}

function taskRow(task: WidgetTask): WidgetRow {
  return {
    id: task.id,
    title: task.title,
    subtitle: task.project?.name ?? null,
    badge: TIMING_BADGE[task.timing],
    path: task.project ? projectPath(task.project.id) : WIDGET_PATHS.tasks,
  };
}

function appointmentRow(item: WidgetAppointment): WidgetRow {
  const time = item.allDay ? "Journée" : formatParisTime(item.startsAt);
  const where = item.company?.name ?? item.project?.name ?? null;
  return {
    id: item.id,
    title: item.title,
    subtitle: [time, where].filter(Boolean).join(" · ") || null,
    badge: null,
    path: item.project ? projectPath(item.project.id) : WIDGET_PATHS.calendar,
  };
}

/** Première action en retard, sinon la première du jour (ADR-016 §5). Aucune autre n'est promue. */
export function pickNextAction(tasks: readonly WidgetTask[]): WidgetTask | null {
  return tasks.find((t) => t.timing === "overdue") ?? tasks.find((t) => t.timing === "today") ?? null;
}

function footerLines(cockpit: WidgetCockpit): string[] {
  const lines: string[] = [];
  if (cockpit.plane.state === "ok") {
    lines.push(`Plane : ${plural(cockpit.plane.total, "ticket actif", "tickets actifs")}`);
  } else if (cockpit.plane.state === "error") {
    lines.push("Plane indisponible");
  }
  if (cockpit.github.status === "ok") {
    const ci = CI_LABEL[cockpit.github.ci];
    const prs = plural(cockpit.github.openPullRequests, "PR ouverte", "PR ouvertes");
    lines.push(`GitHub : ${ci ? `${prs} · ${ci}` : prs}`);
  } else if (cockpit.github.status === "error") {
    lines.push("GitHub indisponible");
  }
  if (cockpit.siteAlerts.total > 0) {
    lines.push(plural(cockpit.siteAlerts.total, "alerte site", "alertes sites"));
  }
  return lines;
}

const LARGE_SHORTCUTS: WidgetShortcut[] = [
  { label: "Tâches", path: WIDGET_PATHS.tasks },
  { label: "Tournée", path: WIDGET_PATHS.tour },
  { label: "Calendrier", path: WIDGET_PATHS.calendar },
];

/** Vrai quand il n'y a ni rendez-vous ni tâche. Plane / GitHub / sites ne rendent pas la journée « non vide ». */
export function isEmptyDay(cockpit: WidgetCockpit): boolean {
  return cockpit.appointments.count === 0 && cockpit.tasks.total === 0;
}

export function buildBoard(cockpit: WidgetCockpit, size: WidgetSize): WidgetBoard {
  const limits = SIZE_LIMITS[size];
  const next = pickNextAction(cockpit.tasks.items);
  return {
    size,
    dateLabel: formatCivilDate(cockpit.civilDate),
    dataTime: formatParisTime(cockpit.generatedAt),
    counts: { appointments: cockpit.appointments.count, tasks: cockpit.tasks.total },
    nextAction: next ? taskRow(next) : null,
    appointments: cockpit.appointments.items.slice(0, limits.appointments).map(appointmentRow),
    tasks: cockpit.tasks.items.slice(0, limits.tasks).map(taskRow),
    footer: size === "large" ? footerLines(cockpit) : [],
    shortcuts: size === "large" ? LARGE_SHORTCUTS : [],
    headerPath: WIDGET_PATHS.home,
  };
}

export type WidgetViewContext = {
  size: WidgetSize;
  mode: WidgetAuthMode;
  nowMs: number;
  /** Mode jeton : expiration saisie à la configuration (non secrète). */
  tokenExpiresAt?: string | null;
};

function tokenBanner(context: WidgetViewContext): WidgetBanner | null {
  if (context.mode !== "token") return null;
  const expiry = tokenExpiry(context.tokenExpiresAt, context.nowMs);
  if (expiry.level === "warning") {
    return { tone: "warning", text: `Jeton : expire dans ${plural(expiry.daysLeft, "jour", "jours")}. Renouvelez-le.` };
  }
  return null;
}

/** Une seule vue décrite pour tous les formats et tous les états : la PWA (React) et les cartes la consomment. */
export function buildWidgetView(state: WidgetState, context: WidgetViewContext): WidgetView {
  const { mode } = context;
  switch (state.status) {
    case "not_configured":
      return {
        kind: "message",
        tone: "info",
        title: "Widget non configuré",
        detail:
          mode === "token"
            ? "Renseignez l'adresse de Versatech OS et le jeton dans la configuration du widget."
            : "Ouvrez Versatech OS pour vous connecter.",
        action: { label: "Ouvrir Versatech OS", path: WIDGET_PATHS.home },
        canRefresh: false,
      };
    case "loading":
      return { kind: "message", tone: "neutral", title: "Chargement…", detail: null, action: null, canRefresh: false };
    case "reauth":
      return {
        kind: "message",
        tone: "danger",
        title: "Reconnexion nécessaire",
        detail:
          mode === "token"
            ? "Le jeton est inconnu, expiré ou révoqué. Émettez-en un nouveau (administrateur)."
            : "La session a expiré.",
        action:
          mode === "token"
            ? { label: "Ouvrir les paramètres", path: WIDGET_PATHS.settings }
            : { label: "Se reconnecter", path: loginPathForWidget() },
        canRefresh: true,
      };
    case "scope":
      return {
        kind: "message",
        tone: "warning",
        title: mode === "token" ? "Périmètre du jeton à revoir" : "Accès refusé",
        detail:
          mode === "token"
            ? "Le jeton n'autorise pas cockpit.read ou un projet a été retiré de son périmètre."
            : "Ce compte n'a pas le droit de lire le cockpit.",
        action: { label: "Ouvrir Versatech OS", path: WIDGET_PATHS.home },
        canRefresh: true,
      };
    case "error":
      return {
        kind: "message",
        tone: "warning",
        title: "Données indisponibles",
        detail: "Versatech OS ne répond pas. Nouvel essai automatique.",
        action: null,
        canRefresh: true,
      };
    case "ok":
    case "stale": {
      const cockpit = state.data;
      if (!cockpit) {
        return { kind: "message", tone: "warning", title: "Données indisponibles", detail: null, action: null, canRefresh: true };
      }
      const warning = tokenBanner(context);
      if (isEmptyDay(cockpit) && state.status === "ok") {
        return {
          kind: "message",
          tone: "neutral",
          title: "Rien de prévu aujourd'hui",
          detail: warning?.text ?? null,
          action: { label: "Ouvrir Versatech OS", path: WIDGET_PATHS.home },
          canRefresh: true,
        };
      }
      const board = buildBoard(cockpit, context.size);
      const staleBanner: WidgetBanner | null =
        state.status === "stale"
          ? { tone: "warning", text: `Hors ligne · données de ${board.dataTime ?? "?"}` }
          : null;
      return { kind: "board", board, banner: staleBanner ?? warning, canRefresh: true };
    }
  }
}
