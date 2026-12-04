import { buildAdaptiveCard, type CardLinkMode } from "./adaptive-card";
import { FIXTURE_BASE_URL, FIXTURE_COCKPIT, FIXTURE_EMPTY_COCKPIT } from "./fixtures";
import { applyResult, initialState, type WidgetState } from "./state";
import { WIDGET_SIZES, type WidgetAuthMode, type WidgetSize } from "./types";
import { buildWidgetView } from "./view-model";

export const SAMPLE_NOW_MS = Date.parse("2026-12-04T13:10:00.000Z");

type Scenario = { name: string; mode: WidgetAuthMode; state: WidgetState; tokenExpiresAt?: string };

function scenarios(): Scenario[] {
  const ok = applyResult(initialState(true), { kind: "ok", data: FIXTURE_COCKPIT }, SAMPLE_NOW_MS);
  return [
    { name: "ok", mode: "token", state: ok },
    { name: "vide", mode: "token", state: applyResult(initialState(true), { kind: "ok", data: FIXTURE_EMPTY_COCKPIT }, SAMPLE_NOW_MS) },
    { name: "hors-ligne", mode: "token", state: applyResult(ok, { kind: "network" }, SAMPLE_NOW_MS) },
    { name: "jeton-expire-bientot", mode: "token", state: ok, tokenExpiresAt: "2026-12-14T13:10:00.000Z" },
    { name: "reconnexion", mode: "token", state: applyResult(ok, { kind: "unauthorized" }, SAMPLE_NOW_MS) },
    { name: "non-configure", mode: "token", state: initialState(false) },
  ];
}

/** Cartes d'exemple (données fictives) à coller dans l'éditeur Adaptive Cards ou le spike du Widget Board. */
export function buildSampleCards(linkMode: CardLinkMode = "openUrl"): Record<string, unknown> {
  const files: Record<string, unknown> = {};
  for (const scenario of scenarios()) {
    for (const size of WIDGET_SIZES as readonly WidgetSize[]) {
      const view = buildWidgetView(scenario.state, {
        size,
        mode: scenario.mode,
        nowMs: SAMPLE_NOW_MS,
        tokenExpiresAt: scenario.tokenExpiresAt,
      });
      files[`${scenario.name}.${size}.json`] = buildAdaptiveCard(view, size, { baseUrl: FIXTURE_BASE_URL, linkMode });
    }
  }
  return files;
}

/** Variante « glass » (image de fond translucide) du scénario nominal : à comparer aux cartes sans fond pendant le spike. */
export function buildGlassSampleCards(): Record<string, unknown> {
  const files: Record<string, unknown> = {};
  const ok = scenarios()[0];
  for (const size of WIDGET_SIZES as readonly WidgetSize[]) {
    const view = buildWidgetView(ok.state, { size, mode: ok.mode, nowMs: SAMPLE_NOW_MS });
    files[`${ok.name}.${size}.json`] = buildAdaptiveCard(view, size, {
      baseUrl: FIXTURE_BASE_URL,
      glassBackground: true,
    });
  }
  return files;
}

export function serializeSample(card: unknown): string {
  return `${JSON.stringify(card, null, 2)}\n`;
}
