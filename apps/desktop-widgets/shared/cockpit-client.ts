import { normalizeBaseUrl } from "./links";
import type {
  WidgetAppointment,
  WidgetCockpit,
  WidgetHost,
  WidgetHostLoad,
  WidgetHostMemory,
  WidgetRef,
  WidgetSitesMonitoring,
  WidgetStorage,
  WidgetTask,
  WidgetTiming,
} from "./types";

export const COCKPIT_PATH = "/api/v1/cockpit";
export const COCKPIT_TIMEOUT_MS = 10_000;

/** Résultat d'un appel. Ne contient jamais le jeton, ni le corps brut d'une erreur. */
export type CockpitFetchResult =
  | { kind: "ok"; data: WidgetCockpit }
  | { kind: "unauthorized" }
  | { kind: "forbidden" }
  | { kind: "not_found" }
  | { kind: "network" }
  | { kind: "server" }
  | { kind: "not_configured" };

export type CockpitFetchOptions = {
  /** Origine de l'instance. Vide : même origine (PWA, cookie de session). */
  baseUrl?: string;
  /** Jeton Bearer. Réservé au provider natif ; jamais journalisé. */
  token?: string | null;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  signal?: AbortSignal;
};

const TIMINGS: readonly string[] = ["overdue", "today", "upcoming", "unscheduled"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function ref(value: unknown): WidgetRef | null {
  if (!isRecord(value)) return null;
  const id = str(value.id);
  const name = str(value.name);
  return id && name ? { id, name } : null;
}

function appointment(value: unknown): WidgetAppointment | null {
  if (!isRecord(value)) return null;
  const id = str(value.id);
  const title = str(value.title);
  const startsAt = str(value.startsAt);
  const endsAt = str(value.endsAt);
  if (!id || !title || !startsAt || !endsAt) return null;
  return {
    id,
    title,
    startsAt,
    endsAt,
    allDay: value.allDay === true,
    company: ref(value.company),
    project: ref(value.project),
  };
}

function task(value: unknown): WidgetTask | null {
  if (!isRecord(value)) return null;
  const id = str(value.id);
  const title = str(value.title);
  const timing = str(value.timing);
  if (!id || !title || !timing || !TIMINGS.includes(timing)) return null;
  return {
    id,
    title,
    priority: str(value.priority) ?? "NORMAL",
    dueAt: str(value.dueAt),
    timing: timing as WidgetTiming,
    project: ref(value.project),
  };
}

function items<T>(value: unknown, parse: (entry: unknown) => T | null): T[] | null {
  if (!Array.isArray(value)) return null;
  return value.map(parse).filter((entry): entry is T => entry !== null);
}

/**
 * Valide l'enveloppe `{ ok: true, data }` et ne garde que les champs utilisés.
 * Un champ requis absent rend la réponse inexploitable (`null`) ; les sections Plane / GitHub / sites restent tolérantes.
 */
export function parseCockpitEnvelope(body: unknown): WidgetCockpit | null {
  if (!isRecord(body) || body.ok !== true || !isRecord(body.data)) return null;
  const data = body.data;
  const generatedAt = str(data.generatedAt);
  const civilDate = str(data.civilDate);
  const timezone = str(data.timezone);
  if (!generatedAt || !civilDate || !timezone) return null;
  if (!isRecord(data.appointments) || !isRecord(data.tasks)) return null;

  const appointmentCount = num(data.appointments.count);
  const appointmentItems = items(data.appointments.items, appointment);
  const taskTotal = num(data.tasks.total);
  const taskItems = items(data.tasks.items, task);
  if (appointmentCount === null || appointmentItems === null || taskTotal === null || taskItems === null) {
    return null;
  }

  const plane = isRecord(data.plane) ? data.plane : {};
  const github = isRecord(data.github) ? data.github : {};
  const siteAlerts = isRecord(data.siteAlerts) ? data.siteAlerts : {};
  const sitesRaw = isRecord(data.sites) ? data.sites : {};
  const alertsRaw = isRecord(sitesRaw.alerts) ? sitesRaw.alerts : {};
  const sites: WidgetSitesMonitoring = {
    total: num(sitesRaw.total) ?? 0,
    up: num(sitesRaw.up) ?? 0,
    down: num(sitesRaw.down) ?? 0,
    unknown: num(sitesRaw.unknown) ?? 0,
    alerts: {
      total: num(alertsRaw.total) ?? 0,
      down: num(alertsRaw.down) ?? 0,
      ssl: num(alertsRaw.ssl) ?? 0,
    },
  };
  let storage: WidgetStorage | null = null;
  if (isRecord(data.storage)) {
    const freeGiB = num(data.storage.freeGiB);
    const totalGiB = num(data.storage.totalGiB);
    const usedRatio = num(data.storage.usedRatio);
    if (freeGiB !== null && totalGiB !== null && usedRatio !== null && totalGiB > 0) {
      storage = { freeGiB, totalGiB, usedRatio };
    }
  }

  const hostRaw = isRecord(data.host) ? data.host : {};
  let memory: WidgetHostMemory | null = null;
  if (isRecord(hostRaw.memory)) {
    const freeGiB = num(hostRaw.memory.freeGiB);
    const totalGiB = num(hostRaw.memory.totalGiB);
    const usedRatio = num(hostRaw.memory.usedRatio);
    if (freeGiB !== null && totalGiB !== null && usedRatio !== null && totalGiB > 0) {
      memory = { freeGiB, totalGiB, usedRatio };
    }
  }
  let load: WidgetHostLoad | null = null;
  if (isRecord(hostRaw.load)) {
    const load1 = num(hostRaw.load.load1);
    const cores = num(hostRaw.load.cores);
    const loadRatio = num(hostRaw.load.loadRatio);
    if (load1 !== null && cores !== null && loadRatio !== null && cores >= 1) {
      load = { load1, cores, loadRatio };
    }
  }
  const host: WidgetHost = { memory, load };

  return {
    generatedAt,
    civilDate,
    timezone,
    appointments: { count: appointmentCount, items: appointmentItems },
    tasks: { total: taskTotal, items: taskItems },
    plane: { state: str(plane.state) ?? "unconfigured", total: num(plane.total) ?? 0 },
    github: {
      status: str(github.status) ?? "unconfigured",
      openPullRequests: num(github.openPullRequests) ?? 0,
      ci: str(github.ci) ?? "unknown",
    },
    siteAlerts: { total: num(siteAlerts.total) ?? 0 },
    sites,
    storage,
    host,
  };
}

/**
 * Lecture du cockpit. Même code pour la PWA (cookie, `baseUrl` vide) et pour un client à jeton.
 * Aucune réessai ici : la cadence et le backoff sont dans `refresh-policy.ts`.
 */
export async function fetchCockpit(options: CockpitFetchOptions = {}): Promise<CockpitFetchResult> {
  const token = options.token?.trim() || null;
  let base = "";
  if (options.baseUrl) {
    const normalized = normalizeBaseUrl(options.baseUrl);
    if (!normalized) return { kind: "not_configured" };
    base = normalized;
  } else if (token) {
    // Un jeton n'est jamais envoyé vers une URL relative ou implicite.
    return { kind: "not_configured" };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? COCKPIT_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  options.signal?.addEventListener("abort", onAbort, { once: true });

  try {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetchImpl(`${base}${COCKPIT_PATH}`, {
      method: "GET",
      headers,
      cache: "no-store",
      credentials: base ? "omit" : "same-origin",
      redirect: token ? "error" : "follow",
      signal: controller.signal,
    });

    if (response.status === 401) return { kind: "unauthorized" };
    if (response.status === 403) return { kind: "forbidden" };
    if (response.status === 404) return { kind: "not_found" };
    if (!response.ok) return { kind: "server" };

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      return { kind: "server" };
    }
    const data = parseCockpitEnvelope(body);
    return data ? { kind: "ok", data } : { kind: "server" };
  } catch {
    return { kind: "network" };
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", onAbort);
  }
}
