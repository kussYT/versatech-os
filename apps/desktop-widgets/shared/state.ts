import type { CockpitFetchResult } from "./cockpit-client";
import type { WidgetCockpit } from "./types";

export type WidgetStatus =
  | "not_configured"
  | "loading"
  | "ok"
  | "stale"
  | "reauth"
  | "scope"
  | "error";

export type WidgetState = {
  status: WidgetStatus;
  /** Dernière lecture valable. Effacée sur 401 / 403 / 404 : on n'affiche plus de données hors droits. */
  data: WidgetCockpit | null;
  /** Échecs consécutifs (réseau / 5xx), pour le backoff. */
  failures: number;
  /** Instant (ms) de la dernière lecture réussie, pour le seuil de 5 min. */
  fetchedAtMs: number | null;
};

export function initialState(configured: boolean): WidgetState {
  return { status: configured ? "loading" : "not_configured", data: null, failures: 0, fetchedAtMs: null };
}

export function applyResult(state: WidgetState, result: CockpitFetchResult, nowMs: number): WidgetState {
  switch (result.kind) {
    case "ok":
      return { status: "ok", data: result.data, failures: 0, fetchedAtMs: nowMs };
    case "unauthorized":
      return { status: "reauth", data: null, failures: 0, fetchedAtMs: null };
    case "forbidden":
    case "not_found":
      return { status: "scope", data: null, failures: 0, fetchedAtMs: null };
    case "not_configured":
      return { status: "not_configured", data: null, failures: 0, fetchedAtMs: null };
    case "network":
    case "server": {
      const failures = state.failures + 1;
      return state.data
        ? { ...state, status: "stale", failures }
        : { status: "error", data: null, failures, fetchedAtMs: null };
    }
  }
}
