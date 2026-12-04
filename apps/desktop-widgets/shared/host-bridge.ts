import { parseCockpitEnvelope, type CockpitFetchResult } from "./cockpit-client";
import { parseWidgetSize, type WidgetSize } from "./types";

/**
 * Pont entre la page `/widget/host` et la fenêtre native Windows (WPF + WebView2, lot W-5, ADR-016 addendum 2).
 *
 * La fenêtre native détient le jeton (Credential Manager) et appelle `GET /api/v1/cockpit`. Elle transmet à la page le
 * corps JSON brut ; la page le valide avec `parseCockpitEnvelope` (même code que la PWA). Le jeton ne traverse jamais ce
 * pont : aucun message ne le contient, dans un sens comme dans l'autre.
 *
 * Les noms de messages sont recopiés dans `windows/desktop-window/Bridge/BridgeMessages.cs` ; un test garde les deux
 * côtés alignés.
 */
export const BRIDGE_TYPES = {
  ready: "ready",
  fetch: "cockpit.fetch",
  size: "size",
  result: "cockpit.result",
  refresh: "refresh",
} as const;

export const HOST_FETCH_TIMEOUT_MS = 20_000;

const OUTCOMES = ["ok", "unauthorized", "forbidden", "not_found", "network", "server", "not_configured"] as const;
type Outcome = (typeof OUTCOMES)[number];

export type HostCockpitReply = {
  id: number;
  result: CockpitFetchResult;
  /** Expiration du jeton saisie à la configuration (non secrète), pour l'avertissement J-14. */
  tokenExpiresAt: string | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOutcome(value: unknown): value is Outcome {
  return typeof value === "string" && (OUTCOMES as readonly string[]).includes(value);
}

/**
 * Valide un message de la fenêtre native. `null` : message ignoré (autre type, forme invalide, corps inexploitable
 * traité comme réponse serveur invalide).
 */
export function parseHostReply(raw: unknown): HostCockpitReply | null {
  if (!isRecord(raw) || raw.type !== BRIDGE_TYPES.result) return null;
  if (typeof raw.id !== "number" || !Number.isInteger(raw.id) || !isOutcome(raw.outcome)) return null;

  const tokenExpiresAt =
    typeof raw.tokenExpiresAt === "string" && !Number.isNaN(Date.parse(raw.tokenExpiresAt)) ? raw.tokenExpiresAt : null;

  if (raw.outcome !== "ok") {
    return { id: raw.id, result: { kind: raw.outcome }, tokenExpiresAt };
  }

  let body: unknown;
  try {
    body = typeof raw.bodyText === "string" ? JSON.parse(raw.bodyText) : null;
  } catch {
    return { id: raw.id, result: { kind: "server" }, tokenExpiresAt };
  }
  const data = parseCockpitEnvelope(body);
  return { id: raw.id, result: data ? { kind: "ok", data } : { kind: "server" }, tokenExpiresAt };
}

/** Sous-ensemble de `window.chrome.webview` (WebView2) dont la page a besoin. */
export type WebViewBridge = {
  postMessage(message: unknown): void;
  addEventListener(type: "message", listener: (event: { data: unknown }) => void): void;
  removeEventListener(type: "message", listener: (event: { data: unknown }) => void): void;
};

export function getWebViewBridge(scope: unknown = globalThis): WebViewBridge | null {
  const chrome = (scope as { chrome?: { webview?: unknown } } | null)?.chrome;
  const webview = chrome?.webview as Partial<WebViewBridge> | undefined;
  if (
    webview &&
    typeof webview.postMessage === "function" &&
    typeof webview.addEventListener === "function" &&
    typeof webview.removeEventListener === "function"
  ) {
    return webview as WebViewBridge;
  }
  return null;
}

export function announceReady(bridge: WebViewBridge): void {
  bridge.postMessage({ type: BRIDGE_TYPES.ready });
}

export function announceSize(bridge: WebViewBridge, size: WidgetSize): void {
  bridge.postMessage({ type: BRIDGE_TYPES.size, size: parseWidgetSize(size) });
}

/** La fenêtre native demande une relecture (configuration enregistrée, menu « Actualiser »). Retourne l'arrêt d'écoute. */
export function onHostRefresh(bridge: WebViewBridge, callback: () => void): () => void {
  const listener = (event: { data: unknown }) => {
    if (isRecord(event.data) && event.data.type === BRIDGE_TYPES.refresh) callback();
  };
  bridge.addEventListener("message", listener);
  return () => bridge.removeEventListener("message", listener);
}

export type HostFetchOptions = {
  signal?: AbortSignal;
  timeoutMs?: number;
  nextId?: () => number;
};

let counter = 0;
const defaultNextId = () => ++counter;

/**
 * Demande une lecture du cockpit à la fenêtre native et attend la réponse portant le même identifiant.
 * Sans réponse dans le délai (ou page abandonnée) : `network`, comme un appel HTTP qui échoue. Pas de réessai ici.
 */
export function requestHostCockpit(
  bridge: WebViewBridge,
  options: HostFetchOptions = {},
): Promise<{ result: CockpitFetchResult; tokenExpiresAt: string | null }> {
  const id = (options.nextId ?? defaultNextId)();
  const timeoutMs = options.timeoutMs ?? HOST_FETCH_TIMEOUT_MS;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: { result: CockpitFetchResult; tokenExpiresAt: string | null }) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      bridge.removeEventListener("message", onMessage);
      options.signal?.removeEventListener("abort", onAbort);
      resolve(value);
    };
    const onMessage = (event: { data: unknown }) => {
      const reply = parseHostReply(event.data);
      if (reply && reply.id === id) finish({ result: reply.result, tokenExpiresAt: reply.tokenExpiresAt });
    };
    const onAbort = () => finish({ result: { kind: "network" }, tokenExpiresAt: null });
    const timer = setTimeout(onAbort, timeoutMs);

    bridge.addEventListener("message", onMessage);
    options.signal?.addEventListener("abort", onAbort, { once: true });
    if (options.signal?.aborted) {
      onAbort();
      return;
    }
    bridge.postMessage({ type: BRIDGE_TYPES.fetch, id });
  });
}
