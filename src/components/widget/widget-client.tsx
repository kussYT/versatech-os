"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { fetchCockpit } from "@widgets/cockpit-client";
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
function useCockpitWidget() {
  const [state, setState] = useState<WidgetState>(() => initialState(true));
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
      const result = await fetchCockpit({ signal: abort.signal });
      if (!abort.signal.aborted) {
        setState((previous) => applyResult(previous, result, Date.now()));
      }
    } finally {
      inFlight.current = false;
      if (!abort.signal.aborted) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!visible) return;
    const delay = nextRefreshDelayMs(state);
    if (delay === null) return;
    const elapsed = state.status === "ok" && state.fetchedAtMs !== null ? Date.now() - state.fetchedAtMs : 0;
    const timer = setTimeout(() => void load(), Math.max(0, delay - elapsed));
    return () => clearTimeout(timer);
  }, [state, visible, load]);

  useEffect(() => {
    if (visible && shouldRefreshOnActivate(stateRef.current, Date.now())) void load();
  }, [visible, load]);

  useEffect(() => () => controller.current?.abort(), []);

  const refresh = useCallback(() => {
    const now = Date.now();
    if (!canManualRefresh(lastManualAt.current, now)) return;
    lastManualAt.current = now;
    void load();
  }, [load]);

  return { state, refreshing, refresh };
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
    <div className="space-y-3">
      <a {...linkProps(board.headerPath)} className="wg-header">
        <span className="block text-base font-semibold">Aujourd&apos;hui</span>
        {board.size !== "compact" && board.dateLabel ? (
          <span className="wg-muted block text-xs">{board.dateLabel}</span>
        ) : null}
      </a>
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
      {banner ? <Banner banner={banner} /> : null}
      {board.size === "compact" ? (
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

export function WidgetClient({ initialSize }: { initialSize: WidgetSize }) {
  const [size, setSize] = useState<WidgetSize>(initialSize);
  const { state, refreshing, refresh } = useCockpitWidget();

  const view = useMemo(
    () => buildWidgetView(state, { size, mode: "session", nowMs: state.fetchedAtMs ?? 0 }),
    [state, size],
  );

  const selectSize = useCallback((next: WidgetSize) => {
    setSize(next);
    const url = new URL(window.location.href);
    url.searchParams.set("format", next);
    window.history.replaceState(null, "", url);
  }, []);

  // La reconnexion reste dans la fenêtre ; les autres liens ouvrent Versatech OS dans le navigateur.
  const linkProps = useCallback((path: string) => {
    const sameWindow = path.startsWith("/connexion");
    return {
      href: deepLink("", path),
      ...(sameWindow ? {} : { target: "_blank", rel: "noopener noreferrer" }),
    };
  }, []);

  return (
    <main className="wg-root">
      <div className="wg-stack">
        {view.kind === "board" ? (
          <Board board={view.board} banner={view.banner} linkProps={linkProps} />
        ) : (
          <section className="wg-panel wg-panel-strong space-y-2 px-4 py-5" aria-live="polite">
            <h1 className={cn("text-base font-semibold", TONE_TEXT[view.tone])}>{view.title}</h1>
            {view.detail ? <p className="wg-muted text-sm">{view.detail}</p> : null}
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

        <footer className="wg-panel flex items-center justify-between gap-2 px-2.5 py-2">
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
