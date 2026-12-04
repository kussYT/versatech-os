/**
 * Worker de monitoring (VTOS-14) : borné en nombre de sites, concurrence, durée et fréquence.
 * Aucune dépendance Prisma : le stockage et le contrôle réseau sont injectés.
 */

import type { IncidentAction, ProbeResult } from "./evaluate";

export type MonitoringTargetRow = {
  companyId: string;
  url: string;
  lastCheckedAt: Date | null;
};

export type RecordCheckInput = {
  companyId: string;
  url: string;
  result: ProbeResult;
  checkedAt: Date;
};

export type MonitoringStore = {
  listTargets: (now: Date) => Promise<readonly MonitoringTargetRow[]>;
  recordCheck: (input: RecordCheckInput) => Promise<readonly IncidentAction[]>;
};

export type MonitoringOptions = {
  maxSites: number;
  concurrency: number;
  minIntervalMs: number;
  maxRunMs: number;
  retryDelayMs: number;
};

export const DEFAULT_MONITORING_OPTIONS: MonitoringOptions = {
  maxSites: 50,
  concurrency: 4,
  minIntervalMs: 10 * 60_000,
  maxRunMs: 4 * 60_000,
  retryDelayMs: 2_000,
};

function clampInt(value: string | undefined, fallback: number, min: number, max: number) {
  if (value === undefined || value.trim() === "") {
    return fallback;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, parsed));
}

/** Variables optionnelles, toujours bornées : une valeur absurde ne peut pas désactiver les limites. */
export function readMonitoringOptions(
  env: Readonly<Record<string, string | undefined>>,
): MonitoringOptions {
  const defaults = DEFAULT_MONITORING_OPTIONS;
  return {
    maxSites: clampInt(env.MONITORING_MAX_SITES, defaults.maxSites, 1, 200),
    concurrency: clampInt(env.MONITORING_CONCURRENCY, defaults.concurrency, 1, 8),
    minIntervalMs:
      clampInt(env.MONITORING_MIN_INTERVAL_MINUTES, defaults.minIntervalMs / 60_000, 1, 1_440) * 60_000,
    maxRunMs: clampInt(env.MONITORING_MAX_RUN_SECONDS, defaults.maxRunMs / 1_000, 10, 900) * 1_000,
    retryDelayMs: defaults.retryDelayMs,
  };
}

export type MonitoringRunSummary = {
  due: number;
  checked: number;
  up: number;
  down: number;
  unknown: number;
  failed: number;
  incidentsOpened: number;
  incidentsResolved: number;
  skippedByDeadline: number;
};

export type RunDeps = {
  store: MonitoringStore;
  probe: (url: string) => Promise<ProbeResult>;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  onError?: (error: unknown, companyId: string) => void;
};

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Les sites jamais contrôlés d'abord, puis les contrôles les plus anciens ; filtre par fréquence minimale. */
export function selectDueTargets(
  targets: readonly MonitoringTargetRow[],
  now: Date,
  options: Pick<MonitoringOptions, "maxSites" | "minIntervalMs">,
) {
  return targets
    .filter(
      (target) =>
        target.lastCheckedAt === null ||
        now.getTime() - target.lastCheckedAt.getTime() >= options.minIntervalMs,
    )
    .sort(
      (left, right) =>
        (left.lastCheckedAt?.getTime() ?? 0) - (right.lastCheckedAt?.getTime() ?? 0) ||
        left.companyId.localeCompare(right.companyId),
    )
    .slice(0, options.maxSites);
}

export async function runMonitoring(
  deps: RunDeps,
  options: MonitoringOptions = DEFAULT_MONITORING_OPTIONS,
): Promise<MonitoringRunSummary> {
  const clock = deps.now ?? (() => new Date());
  const sleep = deps.sleep ?? defaultSleep;
  const startedAt = clock().getTime();

  const targets = await deps.store.listTargets(clock());
  const due = selectDueTargets(targets, clock(), options);

  const summary: MonitoringRunSummary = {
    due: due.length,
    checked: 0,
    up: 0,
    down: 0,
    unknown: 0,
    failed: 0,
    incidentsOpened: 0,
    incidentsResolved: 0,
    skippedByDeadline: 0,
  };

  let cursor = 0;

  async function checkOne(target: MonitoringTargetRow) {
    let result = await deps.probe(target.url);
    if (result.availability === "DOWN") {
      await sleep(options.retryDelayMs);
      const retry = await deps.probe(target.url);
      if (retry.availability !== "UNKNOWN") {
        result = retry;
      }
    }

    const actions = await deps.store.recordCheck({
      companyId: target.companyId,
      url: target.url,
      result,
      checkedAt: clock(),
    });

    summary.checked += 1;
    if (result.availability === "UP") summary.up += 1;
    else if (result.availability === "DOWN") summary.down += 1;
    else summary.unknown += 1;
    for (const action of actions) {
      if (action.type === "open") summary.incidentsOpened += 1;
      else summary.incidentsResolved += 1;
    }
  }

  async function worker() {
    while (cursor < due.length) {
      if (clock().getTime() - startedAt >= options.maxRunMs) {
        return;
      }
      const target = due[cursor];
      cursor += 1;
      if (!target) {
        return;
      }
      try {
        await checkOne(target);
      } catch (error) {
        summary.failed += 1;
        deps.onError?.(error, target.companyId);
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(options.concurrency, due.length) }, worker));

  summary.skippedByDeadline = Math.max(0, due.length - cursor);
  return summary;
}
