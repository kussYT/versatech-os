import type { WidgetState } from "./state";

export const REFRESH_INTERVAL_MS = 15 * 60_000;
export const ACTIVATE_STALE_AFTER_MS = 5 * 60_000;
export const MANUAL_REFRESH_MIN_GAP_MS = 30_000;
export const BACKOFF_MS = [60_000, 120_000, 300_000, 900_000] as const;

/**
 * Délai avant le prochain appel automatique, ou `null` : ne plus appeler (ADR-016 §3).
 * 401 / 403 / 404 / non configuré : arrêt, pas de boucle. Réseau / 5xx : 1 → 2 → 5 → 15 min.
 */
export function nextRefreshDelayMs(state: WidgetState): number | null {
  switch (state.status) {
    case "ok":
      return REFRESH_INTERVAL_MS;
    case "stale":
    case "error":
      return BACKOFF_MS[Math.min(Math.max(state.failures, 1), BACKOFF_MS.length) - 1];
    case "loading":
      return 0;
    case "reauth":
    case "scope":
    case "not_configured":
      return null;
  }
}

/** À l'activation (widget visible) : appel immédiat si les données ont plus de 5 min ou n'existent pas. */
export function shouldRefreshOnActivate(state: WidgetState, nowMs: number): boolean {
  if (nextRefreshDelayMs(state) === null) return false;
  if (state.fetchedAtMs === null) return true;
  return nowMs - state.fetchedAtMs > ACTIVATE_STALE_AFTER_MS;
}

/** « Actualiser » : un appel par 30 s. Une action possible même après 401 (l'utilisateur vient de se reconnecter). */
export function canManualRefresh(lastManualAtMs: number | null, nowMs: number): boolean {
  return lastManualAtMs === null || nowMs - lastManualAtMs >= MANUAL_REFRESH_MIN_GAP_MS;
}
