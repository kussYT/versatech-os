/** Règles pures de l'émission du jeton `cockpit.read` du widget bureau (VTOS-26 / W-6). */

export const COCKPIT_WIDGET_OPERATION = "cockpit.read";
export const COCKPIT_WIDGET_INTEGRATION_NAME = "Widget bureau Windows";
export const WIDGET_TOKEN_DEFAULT_DAYS = 60;
/** Plafond d'ADR-015 : un jeton vit 90 jours au plus. */
export const API_TOKEN_MAX_DAYS = 90;
export const API_TOKEN_MAX_PROJECTS = 50;
export const API_TOKEN_MAX_TEXT = 80;

const DAY_MS = 24 * 60 * 60 * 1000;

export type WidgetTokenScope = "all" | "selection";

export type WidgetTokenRequest = {
  days: number;
  scope: WidgetTokenScope;
  projectIds: string[];
  label: string | null;
  revokePrevious: boolean;
};

export type WidgetTokenParse =
  | { ok: true; value: WidgetTokenRequest }
  | { ok: false; message: string };

export function widgetTokenExpiry(now: Date, days: number): Date {
  return new Date(now.getTime() + days * DAY_MS);
}

/** Entrée d'une action serveur : non fiable, validée champ par champ. */
export function parseWidgetTokenRequest(input: unknown): WidgetTokenParse {
  if (typeof input !== "object" || input === null) {
    return { ok: false, message: "Demande illisible." };
  }
  const raw = input as Record<string, unknown>;

  const days = raw.days;
  if (
    typeof days !== "number" ||
    !Number.isInteger(days) ||
    days < 1 ||
    days > API_TOKEN_MAX_DAYS
  ) {
    return {
      ok: false,
      message: `La durée doit être un nombre entier de jours, entre 1 et ${API_TOKEN_MAX_DAYS}.`,
    };
  }

  if (raw.scope !== "all" && raw.scope !== "selection") {
    return { ok: false, message: "Choisissez le périmètre des projets." };
  }

  let projectIds: string[] = [];
  if (raw.scope === "selection") {
    if (
      !Array.isArray(raw.projectIds) ||
      raw.projectIds.some((id) => typeof id !== "string")
    ) {
      return { ok: false, message: "Sélection de projets illisible." };
    }
    projectIds = [
      ...new Set((raw.projectIds as string[]).map((id) => id.trim()).filter(Boolean)),
    ];
    if (projectIds.length === 0) {
      return { ok: false, message: "Sélectionnez au moins un projet." };
    }
    if (projectIds.length > API_TOKEN_MAX_PROJECTS) {
      return {
        ok: false,
        message: `Limitez le périmètre à ${API_TOKEN_MAX_PROJECTS} projets.`,
      };
    }
  }

  let label: string | null = null;
  if (raw.label !== undefined && raw.label !== null) {
    if (typeof raw.label !== "string") {
      return { ok: false, message: "Libellé illisible." };
    }
    const trimmed = raw.label.trim();
    if (trimmed.length > API_TOKEN_MAX_TEXT) {
      return {
        ok: false,
        message: `Le libellé tient en ${API_TOKEN_MAX_TEXT} caractères au plus.`,
      };
    }
    label = trimmed || null;
  }

  return {
    ok: true,
    value: {
      days,
      scope: raw.scope,
      projectIds,
      label,
      revokePrevious: raw.revokePrevious === true,
    },
  };
}

/**
 * Périmètre « tous les projets » : ADR-015 interdit un jeton sans liste, donc on
 * énumère les projets existants au moment de l'émission, dans la limite du plafond.
 */
export function resolveAllProjectsScope(
  availableIds: readonly string[],
): { ok: true; projectIds: string[] } | { ok: false; message: string } {
  if (availableIds.length === 0) {
    return { ok: false, message: "Aucun projet : le cockpit du widget resterait vide." };
  }
  if (availableIds.length > API_TOKEN_MAX_PROJECTS) {
    return {
      ok: false,
      message: `Plus de ${API_TOKEN_MAX_PROJECTS} projets : choisissez une sélection.`,
    };
  }
  return { ok: true, projectIds: [...availableIds] };
}
