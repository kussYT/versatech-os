import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ProbeResult } from "./evaluate";
import {
  DEFAULT_MONITORING_OPTIONS,
  readMonitoringOptions,
  runMonitoring,
  selectDueTargets,
  type MonitoringStore,
  type MonitoringTargetRow,
  type RecordCheckInput,
} from "./run";

const now = new Date("2026-12-04T14:00:00.000Z");
const minutesAgo = (minutes: number) => new Date(now.getTime() - minutes * 60_000);

function up(): ProbeResult {
  return { httpStatus: 200, availability: "UP", sslValid: true, sslExpiresAt: null, responseTimeMs: 50, errorCode: null };
}
function down(): ProbeResult {
  return { httpStatus: 503, availability: "DOWN", sslValid: null, sslExpiresAt: null, responseTimeMs: 50, errorCode: null };
}

function memoryStore(targets: MonitoringTargetRow[]) {
  const recorded: RecordCheckInput[] = [];
  const store: MonitoringStore = {
    listTargets: async () => targets,
    recordCheck: async (input) => {
      recorded.push(input);
      return input.result.availability === "DOWN" ? [{ type: "open", kind: "DOWN", summary: "x" }] : [];
    },
  };
  return { store, recorded };
}

describe("readMonitoringOptions", () => {
  it("valeurs par défaut quand rien n'est défini", () => {
    assert.deepEqual(readMonitoringOptions({}), DEFAULT_MONITORING_OPTIONS);
  });

  it("borne les valeurs absurdes et ignore le non numérique", () => {
    const options = readMonitoringOptions({
      MONITORING_MAX_SITES: "100000",
      MONITORING_CONCURRENCY: "0",
      MONITORING_MIN_INTERVAL_MINUTES: "abc",
      MONITORING_MAX_RUN_SECONDS: "-5",
    });
    assert.equal(options.maxSites, 200);
    assert.equal(options.concurrency, 1);
    assert.equal(options.minIntervalMs, DEFAULT_MONITORING_OPTIONS.minIntervalMs);
    assert.equal(options.maxRunMs, 10_000);
  });
});

describe("selectDueTargets", () => {
  const options = { maxSites: 2, minIntervalMs: 10 * 60_000 };

  it("jamais contrôlés d'abord, puis plus anciens ; ignore les contrôles récents ; borne le total", () => {
    const targets: MonitoringTargetRow[] = [
      { companyId: "recent", url: "a", lastCheckedAt: minutesAgo(3) },
      { companyId: "old", url: "b", lastCheckedAt: minutesAgo(120) },
      { companyId: "never", url: "c", lastCheckedAt: null },
      { companyId: "older", url: "d", lastCheckedAt: minutesAgo(600) },
    ];
    assert.deepEqual(
      selectDueTargets(targets, now, options).map((target) => target.companyId),
      ["never", "older"],
    );
  });
});

describe("runMonitoring", () => {
  const options = { ...DEFAULT_MONITORING_OPTIONS, concurrency: 2, retryDelayMs: 0 };

  it("contrôle les sites dus, enregistre et compte les incidents", async () => {
    const { store, recorded } = memoryStore([
      { companyId: "a", url: "https://a.test", lastCheckedAt: null },
      { companyId: "b", url: "https://b.test", lastCheckedAt: null },
      { companyId: "fresh", url: "https://fresh.test", lastCheckedAt: minutesAgo(1) },
    ]);
    const summary = await runMonitoring(
      { store, probe: async (url) => (url.includes("b.test") ? down() : up()), now: () => now },
      options,
    );

    assert.equal(summary.due, 2);
    assert.equal(summary.checked, 2);
    assert.equal(summary.up, 1);
    assert.equal(summary.down, 1);
    assert.equal(summary.incidentsOpened, 1);
    assert.deepEqual(recorded.map((entry) => entry.companyId).sort(), ["a", "b"]);
  });

  it("relance une fois un DOWN avant de conclure (anti-faux positif)", async () => {
    const { store, recorded } = memoryStore([{ companyId: "a", url: "https://a.test", lastCheckedAt: null }]);
    let calls = 0;
    const summary = await runMonitoring(
      {
        store,
        probe: async () => {
          calls += 1;
          return calls === 1 ? down() : up();
        },
        now: () => now,
      },
      options,
    );

    assert.equal(calls, 2);
    assert.equal(summary.up, 1);
    assert.equal(recorded[0]?.result.availability, "UP");
  });

  it("garde le DOWN confirmé quand le retry est UNKNOWN (DNS temporaire, URL refusée)", async () => {
    const { store, recorded } = memoryStore([{ companyId: "a", url: "https://a.test", lastCheckedAt: null }]);
    let calls = 0;
    const summary = await runMonitoring(
      {
        store,
        probe: async () => {
          calls += 1;
          return calls === 1
            ? down()
            : { httpStatus: null, availability: "UNKNOWN", sslValid: null, sslExpiresAt: null, responseTimeMs: 1, errorCode: "dns_unavailable" };
        },
        now: () => now,
      },
      options,
    );

    assert.equal(summary.down, 1);
    assert.equal(summary.unknown, 0);
    assert.equal(recorded[0]?.result.availability, "DOWN");
  });

  it("respecte la concurrence maximale", async () => {
    const targets = Array.from({ length: 10 }, (_, index) => ({
      companyId: `c${index}`,
      url: `https://c${index}.test`,
      lastCheckedAt: null,
    }));
    const { store } = memoryStore(targets);
    let active = 0;
    let peak = 0;
    await runMonitoring(
      {
        store,
        now: () => now,
        probe: async () => {
          active += 1;
          peak = Math.max(peak, active);
          await new Promise((resolve) => setTimeout(resolve, 5));
          active -= 1;
          return up();
        },
      },
      { ...options, concurrency: 3 },
    );
    assert.equal(peak, 3);
  });

  it("s'arrête à l'échéance globale sans lancer de nouveaux sites", async () => {
    const targets = Array.from({ length: 5 }, (_, index) => ({
      companyId: `c${index}`,
      url: `https://c${index}.test`,
      lastCheckedAt: null,
    }));
    const { store } = memoryStore(targets);
    let current = now.getTime();
    const summary = await runMonitoring(
      {
        store,
        now: () => new Date(current),
        probe: async () => {
          current += 6_000;
          return up();
        },
      },
      { ...options, concurrency: 1, maxRunMs: 10_000 },
    );

    assert.equal(summary.checked, 2);
    assert.equal(summary.skippedByDeadline, 3);
  });

  it("une erreur sur un site n'interrompt pas les autres", async () => {
    const { store, recorded } = memoryStore([
      { companyId: "boom", url: "https://boom.test", lastCheckedAt: null },
      { companyId: "ok", url: "https://ok.test", lastCheckedAt: null },
    ]);
    const errors: string[] = [];
    const summary = await runMonitoring(
      {
        store,
        now: () => now,
        probe: async (url) => {
          if (url.includes("boom")) throw new Error("kaboom");
          return up();
        },
        onError: (_error, companyId) => errors.push(companyId),
      },
      { ...options, concurrency: 1 },
    );

    assert.equal(summary.failed, 1);
    assert.equal(summary.checked, 1);
    assert.deepEqual(errors, ["boom"]);
    assert.deepEqual(recorded.map((entry) => entry.companyId), ["ok"]);
  });
});
