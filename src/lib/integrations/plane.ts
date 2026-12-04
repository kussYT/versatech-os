import "server-only";

import { logServerError } from "@/lib/observability/log-error";

import {
  isPlaneWorkItemActive,
  mapPlaneProject,
  mapPlaneState,
  mapPlaneWorkItem,
  type PlaneProject,
  type PlaneRawProject,
  type PlaneRawState,
  type PlaneRawWorkItem,
  type PlaneState,
  type PlaneWorkItem,
} from "./plane-mapping";

export * from "./plane-mapping";

const DEFAULT_API_BASE_URL = "https://api.plane.so";
const DEFAULT_APP_BASE_URL = "https://app.plane.so";
const API_PREFIX = "/api/v1";
const REQUEST_TIMEOUT_MS = 8_000;
const PAGE_SIZE = 100;
const MAX_PAGES = 10;
const WORKSPACE_SLUG_PATTERN = /^[A-Za-z0-9_-]+$/;

export type PlaneErrorCode =
  | "unconfigured"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "rate_limited"
  | "invalid_response"
  | "unavailable";

export type PlaneFetchError = {
  code: PlaneErrorCode;
  message: string;
};

export type PlaneFetchResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: PlaneFetchError };

type PlaneConfig = {
  apiKey: string;
  workspaceSlug: string;
  apiBaseUrl: string;
  appBaseUrl: string;
};

type PlanePage<T> = {
  results?: T[] | unknown;
  next_cursor?: unknown;
  next_page_results?: unknown;
};

function failure<T>(code: PlaneErrorCode, message: string): PlaneFetchResult<T> {
  return { ok: false, error: { code, message } };
}

function readHttpsUrl(value: string | undefined, fallback: string) {
  const trimmed = value?.trim();
  if (!trimmed) {
    return fallback;
  }

  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:") {
      return null;
    }
    return url.origin + url.pathname.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

export function getPlaneConfig(): PlaneConfig | null {
  const apiKey = process.env.PLANE_API_KEY?.trim();
  const workspaceSlug = process.env.PLANE_WORKSPACE_SLUG?.trim();
  if (!apiKey || !workspaceSlug || !WORKSPACE_SLUG_PATTERN.test(workspaceSlug)) {
    return null;
  }

  const apiBaseUrl = readHttpsUrl(
    process.env.PLANE_API_BASE_URL,
    DEFAULT_API_BASE_URL,
  );
  const appBaseUrl = readHttpsUrl(
    process.env.PLANE_APP_BASE_URL,
    DEFAULT_APP_BASE_URL,
  );
  if (!apiBaseUrl || !appBaseUrl) {
    return null;
  }

  return { apiKey, workspaceSlug, apiBaseUrl, appBaseUrl };
}

export function isPlaneConfigured() {
  return getPlaneConfig() !== null;
}

export async function fetchPlaneProjects(): Promise<
  PlaneFetchResult<PlaneProject[]>
> {
  const config = getPlaneConfig();
  if (!config) {
    return unconfigured();
  }

  const pages = await planeGetAll<PlaneRawProject>(
    config,
    `/workspaces/${encodeURIComponent(config.workspaceSlug)}/projects/`,
  );
  if (!pages.ok) {
    return pages;
  }

  const projects = pages.data
    .map((raw) =>
      mapPlaneProject(raw, {
        appBaseUrl: config.appBaseUrl,
        workspaceSlug: config.workspaceSlug,
      }),
    )
    .filter((project): project is PlaneProject => project !== null);

  return { ok: true, data: projects };
}

export async function fetchPlaneProjectStates(
  projectId: string,
): Promise<PlaneFetchResult<PlaneState[]>> {
  const config = getPlaneConfig();
  if (!config) {
    return unconfigured();
  }

  return fetchStates(config, projectId);
}

/**
 * Work items non terminés (hors `Done` / `Cancelled`) du workspace, ou d'un
 * seul projet Plane si `projectId` est fourni. Lecture seule.
 */
export async function fetchPlaneActiveWorkItems(options?: {
  projectId?: string;
}): Promise<PlaneFetchResult<PlaneWorkItem[]>> {
  const config = getPlaneConfig();
  if (!config) {
    return unconfigured();
  }

  const projects = await fetchPlaneProjects();
  if (!projects.ok) {
    return projects;
  }

  const targets = options?.projectId
    ? projects.data.filter((project) => project.id === options.projectId)
    : projects.data;

  if (options?.projectId && targets.length === 0) {
    return failure("not_found", "Projet Plane introuvable dans ce workspace.");
  }

  const items: PlaneWorkItem[] = [];

  for (const project of targets) {
    const states = await fetchStates(config, project.id);
    if (!states.ok) {
      return states;
    }
    const statesById = new Map(states.data.map((state) => [state.id, state]));

    const raws = await planeGetAll<PlaneRawWorkItem>(
      config,
      `/workspaces/${encodeURIComponent(config.workspaceSlug)}/projects/${encodeURIComponent(project.id)}/work-items/`,
    );
    if (!raws.ok) {
      return raws;
    }

    for (const raw of raws.data) {
      const item = mapPlaneWorkItem(raw, {
        project,
        states: statesById,
        appBaseUrl: config.appBaseUrl,
        workspaceSlug: config.workspaceSlug,
      });
      if (item && isPlaneWorkItemActive(item)) {
        items.push(item);
      }
    }
  }

  return { ok: true, data: items };
}

async function fetchStates(
  config: PlaneConfig,
  projectId: string,
): Promise<PlaneFetchResult<PlaneState[]>> {
  const pages = await planeGetAll<PlaneRawState>(
    config,
    `/workspaces/${encodeURIComponent(config.workspaceSlug)}/projects/${encodeURIComponent(projectId)}/states/`,
  );
  if (!pages.ok) {
    return pages;
  }

  return {
    ok: true,
    data: pages.data
      .map(mapPlaneState)
      .filter((state): state is PlaneState => state !== null),
  };
}

function unconfigured<T>(): PlaneFetchResult<T> {
  return failure("unconfigured", "Plane n'est pas configuré sur le serveur.");
}

async function planeGetAll<T>(
  config: PlaneConfig,
  path: string,
): Promise<PlaneFetchResult<T[]>> {
  const collected: T[] = [];
  let cursor: string | null = null;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const query = new URLSearchParams({ per_page: String(PAGE_SIZE) });
    if (cursor) {
      query.set("cursor", cursor);
    }

    const response: PlaneFetchResult<PlanePage<T>> = await planeGet<
      PlanePage<T>
    >(config, `${path}?${query.toString()}`);
    if (!response.ok) {
      return response;
    }

    const results = response.data.results;
    if (!Array.isArray(results)) {
      return failure("invalid_response", "Réponse Plane inattendue.");
    }
    collected.push(...results);

    const next = response.data.next_cursor;
    if (response.data.next_page_results !== true || typeof next !== "string") {
      return { ok: true, data: collected };
    }
    cursor = next;
  }

  return { ok: true, data: collected };
}

async function planeGet<T>(
  config: PlaneConfig,
  pathWithQuery: string,
): Promise<PlaneFetchResult<T>> {
  try {
    const response = await fetch(
      `${config.apiBaseUrl}${API_PREFIX}${pathWithQuery}`,
      {
        method: "GET",
        headers: {
          Accept: "application/json",
          "X-API-Key": config.apiKey,
          "User-Agent": "VersaTech-OS",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    );

    if (response.status === 401) {
      return failure("unauthorized", "La clé API Plane est invalide ou expirée.");
    }
    if (response.status === 403) {
      return failure("forbidden", "Accès Plane refusé pour cette clé API.");
    }
    if (response.status === 404) {
      return failure("not_found", "Ressource Plane introuvable.");
    }
    if (response.status === 429) {
      return failure("rate_limited", "Quota de l'API Plane atteint.");
    }
    if (!response.ok) {
      return failure("unavailable", "Plane est temporairement indisponible.");
    }

    try {
      return { ok: true, data: (await response.json()) as T };
    } catch {
      return failure("invalid_response", "Réponse Plane inattendue.");
    }
  } catch (error) {
    logServerError("plane", error);
    return failure("unavailable", "Impossible de joindre l'API Plane.");
  }
}
