import { WIDGET_PATHS, loginPathForWidget, projectPath } from "./links";
import { formatCivilDate, formatParisTime } from "./paris-time";
import type { WidgetState } from "./state";
import { tokenExpiry } from "./token-expiry";
import type {
  WidgetAppointment,
  WidgetAuthMode,
  WidgetCockpit,
  WidgetSize,
  WidgetSitesMonitoring,
  WidgetStorage,
  WidgetTask,
  WidgetTiming,
} from "./types";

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

export type WidgetHudRing = {
  id: "sites-up" | "storage" | "sites-health";
  label: string;
  metric: string;
  /** 0..1 ; null = anneau inactif (métrique absente). */
  ratio: number | null;
  tone: WidgetTone;
};

export type WidgetHud = {
  rings: readonly WidgetHudRing[];
};

export type WidgetBoard = {
  size: WidgetSize;
  dateLabel: string | null;
  dataTime: string | null;
  counts: { appointments: number; tasks: number };
  /** Jour civil sans RDV ni tâche : message court à la place des listes. */
  emptyDay: boolean;
  nextAction: WidgetRow | null;
  appointments: WidgetRow[];
  tasks: WidgetRow[];
  /** Lignes d'état Plane / GitHub / sites, Large seulement. */
  footer: string[];
  shortcuts: WidgetShortcut[];
  headerPath: string;
  hud: WidgetHud;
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
      hud: WidgetHud | null;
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

function clampRatio(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function formatGiB(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(1);
}

/** Anneaux HUD : sites up, Go restants (hôte), état (sans alerte DOWN/SSL). */
export function buildHud(sites: WidgetSitesMonitoring, storage: WidgetStorage | null): WidgetHud {
  const sitesRatio = sites.total > 0 ? clampRatio(sites.up / sites.total) : null;
  const sitesTone: WidgetTone =
    sites.total === 0 ? "neutral" : sites.down > 0 ? "danger" : sites.unknown > 0 ? "warning" : "info";

  const healthy = Math.max(0, sites.total - sites.alerts.down - sites.alerts.ssl);
  const healthRatio = sites.total > 0 ? clampRatio(healthy / sites.total) : null;
  const healthTone: WidgetTone =
    sites.total === 0
      ? "neutral"
      : sites.alerts.down > 0
        ? "danger"
        : sites.alerts.ssl > 0
          ? "warning"
          : "info";

  const storageRatio = storage ? clampRatio(storage.freeGiB / storage.totalGiB) : null;
  const storageTone: WidgetTone =
    storage === null
      ? "neutral"
      : storage.usedRatio >= 0.9
        ? "danger"
        : storage.usedRatio >= 0.75
          ? "warning"
          : "info";

  return {
    rings: [
      {
        id: "sites-up",
        label: "Sites up",
        metric: sites.total === 0 ? "—" : `${sites.up}/${sites.total}`,
        ratio: sitesRatio,
        tone: sitesTone,
      },
      {
        id: "storage",
        label: "Go restants",
        metric: storage ? `${formatGiB(storage.freeGiB)} Go` : "N/D",
        ratio: storageRatio,
        tone: storageTone,
      },
      {
        id: "sites-health",
        label: "État sites",
        metric:
          sites.total === 0
            ? "—"
            : sites.alerts.total === 0
              ? "OK"
              : plural(sites.alerts.total, "alerte", "alertes"),
        ratio: healthRatio,
        tone: healthTone,
      },
    ],
  };
}

export function buildBoard(cockpit: WidgetCockpit, size: WidgetSize): WidgetBoard {
  const limits = SIZE_LIMITS[size];
  const next = pickNextAction(cockpit.tasks.items);
  const empty = isEmptyDay(cockpit);
  return {
    size,
    dateLabel: formatCivilDate(cockpit.civilDate),
    dataTime: formatParisTime(cockpit.generatedAt),
    counts: { appointments: cockpit.appointments.count, tasks: cockpit.tasks.total },
    emptyDay: empty,
    nextAction: empty ? null : next ? taskRow(next) : null,
    appointments: empty ? [] : cockpit.appointments.items.slice(0, limits.appointments).map(appointmentRow),
    tasks: empty ? [] : cockpit.tasks.items.slice(0, limits.tasks).map(taskRow),
    footer: size === "large" ? footerLines(cockpit) : [],
    shortcuts: size === "large" ? LARGE_SHORTCUTS : [],
    headerPath: WIDGET_PATHS.home,
    hud: buildHud(cockpit.sites, cockpit.storage),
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
        hud: null,
      };
    case "loading":
      return {
        kind: "message",
        tone: "neutral",
        title: "Chargement…",
        detail: null,
        action: null,
        canRefresh: false,
        hud: null,
      };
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
        hud: null,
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
        hud: null,
      };
    case "error":
      return {
        kind: "message",
        tone: "warning",
        title: "Données indisponibles",
        detail: "Versatech OS ne répond pas. Nouvel essai automatique.",
        action: null,
        canRefresh: true,
        hud: null,
      };
    case "ok":
    case "stale": {
      const cockpit = state.data;
      if (!cockpit) {
        return {
          kind: "message",
          tone: "warning",
          title: "Données indisponibles",
          detail: null,
          action: null,
          canRefresh: true,
          hud: null,
        };
      }
      const warning = tokenBanner(context);
      const board = buildBoard(cockpit, context.size);
      const staleBanner: WidgetBanner | null =
        state.status === "stale"
          ? { tone: "warning", text: `Hors ligne · données de ${board.dataTime ?? "?"}` }
          : null;
      // Jour vide : on garde le board (HUD monitoring visible) plutôt qu'un écran message seul.
      return { kind: "board", board, banner: staleBanner ?? warning, canRefresh: true };
    }
  }
}
