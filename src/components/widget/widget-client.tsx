"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { fetchCockpit, type CockpitFetchResult } from "@widgets/cockpit-client";
import {
  announceReady,
  announceSize,
  getWebViewBridge,
  onHostRefresh,
  requestHostCockpit,
  type WebViewBridge,
} from "@widgets/host-bridge";
import { deepLink } from "@widgets/links";
import {
  canManualRefresh,
  nextRefreshDelayMs,
  shouldRefreshOnActivate,
} from "@widgets/refresh-policy";
import { applyResult, initialState, type WidgetState } from "@widgets/state";
import { WIDGET_SIZES, type WidgetSize } from "@widgets/types";
import {
  buildWidgetView,
  type WidgetBanner,
  type WidgetBoard,
  type WidgetHud,
  type WidgetHudMeter,
  type WidgetHudRing,
  type WidgetRow,
  type WidgetShortcut,
  type WidgetTone,
} from "@widgets/view-model";
import { cn } from "@/lib/cn";
import "./glass-tokens.generated.css";
import "./widget-glass.css";

const SIZE_LABELS: Record<WidgetSize, string> = { compact: "Compact", medium: "Moyen", large: "Large" };

const TONE_TEXT: Record<WidgetTone, string> = {
  neutral: "wg-tone-neutral",
  info: "wg-tone-info",
  warning: "wg-tone-warning",
  danger: "wg-tone-danger",
};

function subscribeVisibility(onChange: () => void) {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

function usePageVisible() {
  return useSyncExternalStore(
    subscribeVisibility,
    () => document.visibilityState === "visible",
    () => true,
  );
}

/**
 * Lit `GET /api/v1/cockpit` avec le cookie de session du navigateur : aucun jeton n'est stocké ni envoyé.
 * Cadence et arrêts : `refresh-policy.ts` (15 min visible, aucun appel masqué, arrêt sur 401 / 403 / 404).
 */
function useCockpitWidget(bridge: WebViewBridge | null, enabled: boolean) {
  const [state, setState] = useState<WidgetState>(() => initialState(true));
  const [tokenExpiresAt, setTokenExpiresAt] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const visible = usePageVisible();
  const stateRef = useRef(state);
  const inFlight = useRef(false);
  const lastManualAt = useRef<number | null>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const load = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    const abort = new AbortController();
    controller.current = abort;
    setRefreshing(true);
    try {
      let result: CockpitFetchResult;
      if (bridge) {
        const reply = await requestHostCockpit(bridge, { signal: abort.signal });
        result = reply.result;
        if (!abort.signal.aborted) setTokenExpiresAt(reply.tokenExpiresAt);
      } else {
        result = await fetchCockpit({ signal: abort.signal });
      }
      if (!abort.signal.aborted) {
        setState((previous) => applyResult(previous, result, Date.now()));
      }
    } finally {
      inFlight.current = false;
      if (!abort.signal.aborted) setRefreshing(false);
    }
  }, [bridge]);

  useEffect(() => {
    if (!visible || !enabled) return;
    const delay = nextRefreshDelayMs(state);
    if (delay === null) return;
    const elapsed = state.status === "ok" && state.fetchedAtMs !== null ? Date.now() - state.fetchedAtMs : 0;
    const timer = setTimeout(() => void load(), Math.max(0, delay - elapsed));
    return () => clearTimeout(timer);
  }, [state, visible, enabled, load]);

  useEffect(() => {
    if (enabled && visible && shouldRefreshOnActivate(stateRef.current, Date.now())) void load();
  }, [visible, enabled, load]);

  useEffect(() => () => controller.current?.abort(), []);

  useEffect(() => {
    if (!bridge) return;
    announceReady(bridge);
    return onHostRefresh(bridge, () => void load());
  }, [bridge, load]);

  const refresh = useCallback(() => {
    const now = Date.now();
    if (!canManualRefresh(lastManualAt.current, now)) return;
    lastManualAt.current = now;
    void load();
  }, [load]);

  return { state, refreshing, refresh, tokenExpiresAt };
}

function Row({ row, linkProps }: { row: WidgetRow; linkProps: (path: string) => object }) {
  return (
    <li>
      <a
        {...linkProps(row.path)}
        className="wg-row"
      >
        <span className="block truncate text-sm font-semibold">{row.title}</span>
        {row.badge || row.subtitle ? (
          <span className="wg-muted block truncate text-xs">
            {row.badge ? (
              <span className={cn("font-medium", TONE_TEXT[row.badge.tone])}>{row.badge.label}</span>
            ) : null}
            {row.badge && row.subtitle ? " · " : null}
            {row.subtitle}
          </span>
        ) : null}
      </a>
    </li>
  );
}

function Section({
  title,
  rows,
  linkProps,
}: {
  title: string;
  rows: WidgetRow[];
  linkProps: (path: string) => object;
}) {
  if (rows.length === 0) return null;
  return (
    <section className="space-y-1.5">
      <h2 className="wg-faint text-xs font-semibold uppercase tracking-wide">{title}</h2>
      <ul className="space-y-1.5">
        {rows.map((row) => (
          <Row key={row.id} row={row} linkProps={linkProps} />
        ))}
      </ul>
    </section>
  );
}

function Banner({ banner }: { banner: WidgetBanner }) {
  return (
    <p role="status" className={cn("wg-panel wg-panel-strong px-3 py-1.5 text-xs font-medium", TONE_TEXT[banner.tone])}>
      {banner.text}
    </p>
  );
}

const RING_R = 42;
const RING_C = 2 * Math.PI * RING_R;

function ringToneClass(tone: WidgetTone): string {
  if (tone === "danger") return "is-danger";
  if (tone === "warning") return "is-warning";
  if (tone === "neutral") return "is-muted";
  return "";
}

function HudRing({ ring }: { ring: WidgetHudRing }) {
  const ratio = ring.ratio;
  const offset = ratio === null ? RING_C : RING_C * (1 - Math.min(1, Math.max(0, ratio)));
  return (
    <div className="wg-ring">
      <svg className="wg-ring-svg" viewBox="0 0 100 100" aria-hidden="true">
        <circle className="wg-ring-track" cx="50" cy="50" r={RING_R} />
        <circle
          className={cn("wg-ring-value", ringToneClass(ring.tone))}
          cx="50"
          cy="50"
          r={RING_R}
          strokeDasharray={RING_C}
          strokeDashoffset={offset}
        />
      </svg>
      <span className="wg-ring-metric">{ring.metric}</span>
      <span className="wg-ring-label">{ring.label}</span>
    </div>
  );
}

function HudMeter({ meter }: { meter: WidgetHudMeter }) {
  const width = meter.ratio === null ? 0 : Math.round(Math.min(1, Math.max(0, meter.ratio)) * 100);
  return (
    <div className="wg-meter">
      <div className="wg-meter-head">
        <span className="wg-meter-label">{meter.label}</span>
        <span className={cn("wg-meter-metric", TONE_TEXT[meter.tone])}>{meter.metric}</span>
      </div>
      <div className="wg-meter-track" aria-hidden="true">
        <span
          className={cn("wg-meter-fill", ringToneClass(meter.tone))}
          style={{ width: `${width}%` }}
        />
      </div>
      {meter.detail ? <span className="wg-meter-detail">{meter.detail}</span> : null}
    </div>
  );
}

function MonitoringHud({ hud }: { hud: WidgetHud }) {
  return (
    <section className="wg-panel" aria-label="Monitoring">
      <div className="wg-hud">
        {hud.rings.map((ring) => (
          <HudRing key={ring.id} ring={ring} />
        ))}
      </div>
      {hud.statusLine ? <p className="wg-hud-status">{hud.statusLine}</p> : null}
      <div className="wg-meters" aria-label="Hôte VPS">
        {hud.meters.map((meter) => (
          <HudMeter key={meter.id} meter={meter} />
        ))}
      </div>
    </section>
  );
}

function Board({
  board,
  banner,
  linkProps,
}: {
  board: WidgetBoard;
  banner: WidgetBanner | null;
  linkProps: (path: string) => object;
}) {
  return (
    <div className="wg-stack-main">
      <a {...linkProps(board.headerPath)} className="wg-header">
        <span className="wg-brand">Versatech OS</span>
        <span className="wg-title block text-base font-semibold">Aujourd&apos;hui</span>
        {board.size !== "compact" && board.dateLabel ? (
          <span className="wg-muted block text-xs">{board.dateLabel}</span>
        ) : null}
      </a>
      {banner ? <Banner banner={banner} /> : null}
      <MonitoringHud hud={board.hud} />
      <dl className="grid grid-cols-2 gap-2">
        <div className="wg-panel px-3 py-2">
          <dd className="wg-stat-value">{board.counts.appointments}</dd>
          <dt className="wg-muted text-xs">rendez-vous</dt>
        </div>
        <div className="wg-panel px-3 py-2">
          <dd className="wg-stat-value">{board.counts.tasks}</dd>
          <dt className="wg-muted text-xs">{board.counts.tasks > 1 ? "tâches" : "tâche"}</dt>
        </div>
      </dl>
      {board.emptyDay ? (
        <section className="wg-panel wg-panel-strong wg-empty">
          <h2 className="text-sm font-semibold">Rien de prévu aujourd&apos;hui</h2>
          <a {...linkProps(board.headerPath)} className="wg-button-primary">
            Ouvrir Versatech OS
          </a>
        </section>
      ) : board.size === "compact" ? (
        board.nextAction ? (
          <section className="space-y-1.5">
            <h2 className="wg-faint text-xs font-semibold uppercase tracking-wide">Prochaine action</h2>
            <ul>
              <Row row={board.nextAction} linkProps={linkProps} />
            </ul>
          </section>
        ) : null
      ) : (
        <>
          <Section title="Rendez-vous" rows={board.appointments} linkProps={linkProps} />
          <Section title="Tâches" rows={board.tasks} linkProps={linkProps} />
        </>
      )}
      {board.footer.length > 0 ? <p className="wg-muted text-xs">{board.footer.join(" · ")}</p> : null}
      {board.shortcuts.length > 0 ? (
        <nav aria-label="Raccourcis" className="flex flex-wrap gap-2">
          {board.shortcuts.map((shortcut: WidgetShortcut) => (
            <a
              key={shortcut.path}
              {...linkProps(shortcut.path)}
              className="wg-chip"
            >
              {shortcut.label}
            </a>
          ))}
        </nav>
      ) : null}
      {board.size === "large" && board.dataTime ? (
        <p className="wg-faint text-xs">Données de {board.dataTime}</p>
      ) : null}
    </div>
  );
}

function subscribeNothing() {
  return () => {};
}

/** `window.chrome.webview` n'existe que dans la fenêtre native Windows (WebView2) ; `null` côté serveur et ailleurs. */
function useWebViewBridge(): WebViewBridge | null {
  return useSyncExternalStore(
    subscribeNothing,
    () => getWebViewBridge(window),
    () => null,
  );
}

type WidgetSource = "session" | "host";

/**
 * `session` : PWA `/widget`, cookie du navigateur.
 * `host`    : `/widget/host`, fenêtre native Windows : les données viennent du pont WebView2, le jeton reste côté natif.
 */
export function WidgetClient({ initialSize, source = "session" }: { initialSize: WidgetSize; source?: WidgetSource }) {
  const host = source === "host";
  const detectedBridge = useWebViewBridge();
  const bridge = host ? detectedBridge : null;
  const mounted = useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  );
  const [size, setSize] = useState<WidgetSize>(initialSize);
  const { state, refreshing, refresh, tokenExpiresAt } = useCockpitWidget(bridge, !host || bridge !== null);

  const view = useMemo(
    () =>
      buildWidgetView(state, {
        size,
        mode: host ? "token" : "session",
        nowMs: state.fetchedAtMs ?? 0,
        tokenExpiresAt,
      }),
    [state, size, host, tokenExpiresAt],
  );

  const selectSize = useCallback((next: WidgetSize) => {
    setSize(next);
    const url = new URL(window.location.href);
    url.searchParams.set("format", next);
    window.history.replaceState(null, "", url);
    if (bridge) announceSize(bridge, next);
  }, [bridge]);

  // La reconnexion reste dans la fenêtre ; les autres liens ouvrent Versatech OS dans le navigateur.
  const linkProps = useCallback((path: string) => {
    const sameWindow = !host && path.startsWith("/connexion");
    return {
      href: deepLink("", path),
      ...(sameWindow ? {} : { target: "_blank", rel: "noopener noreferrer" }),
    };
  }, [host]);

  if (host && mounted && !bridge) {
    return (
      <main className="wg-root wg-host">
        <div className="wg-stack">
          <section className="wg-panel wg-panel-strong space-y-2 px-4 py-5" aria-live="polite">
            <h1 className="text-base font-semibold">Fenêtre Windows uniquement</h1>
            <p className="wg-muted text-sm">
              Cette page est affichée par l&apos;application Versatech OS pour Windows. Dans un navigateur, utilisez la
              page Aujourd&apos;hui.
            </p>
            <a href="/widget" className="wg-button-primary">
              Ouvrir Aujourd&apos;hui
            </a>
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className={cn("wg-root", host && "wg-host")}>
      <div className="wg-stack">
        {view.kind === "board" ? (
          <Board board={view.board} banner={view.banner} linkProps={linkProps} />
        ) : (
          <section className="wg-panel wg-panel-strong wg-stack-main space-y-2 px-4 py-5" aria-live="polite">
            <h1 className={cn("text-base font-semibold", TONE_TEXT[view.tone])}>{view.title}</h1>
            {view.detail ? <p className="wg-muted text-sm">{view.detail}</p> : null}
            {host && state.status === "not_configured" ? (
              <p className="wg-muted text-sm">Clic droit sur la barre du haut, puis « Configurer… ».</p>
            ) : null}
            {view.action ? (
              <a
                {...linkProps(view.action.path)}
                className="wg-button-primary"
              >
                {view.action.label}
              </a>
            ) : null}
          </section>
        )}

        <footer className="wg-panel wg-footer-bar flex items-center justify-between gap-2 px-2.5 py-2">
          <div role="group" aria-label="Format du widget" className="flex gap-1">
            {WIDGET_SIZES.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => selectSize(option)}
                aria-pressed={size === option}
                className="wg-chip"
              >
                {SIZE_LABELS[option]}
              </button>
            ))}
          </div>
          {view.canRefresh ? (
            <button
              type="button"
              onClick={refresh}
              disabled={refreshing}
              className="wg-chip"
            >
              {refreshing ? "Actualisation…" : "Actualiser"}
            </button>
          ) : null}
        </footer>
      </div>
    </main>
  );
}
