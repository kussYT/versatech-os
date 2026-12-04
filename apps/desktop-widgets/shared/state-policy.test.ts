import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  ACTIVATE_STALE_AFTER_MS,
  BACKOFF_MS,
  REFRESH_INTERVAL_MS,
  canManualRefresh,
  nextRefreshDelayMs,
  shouldRefreshOnActivate,
} from "./refresh-policy";
import { FIXTURE_COCKPIT } from "./fixtures";
import { applyResult, initialState } from "./state";
import { recommendedExpiryIso, tokenExpiry } from "./token-expiry";

const NOW = Date.parse("2026-12-04T13:00:00.000Z");
const ok = applyResult(initialState(true), { kind: "ok", data: FIXTURE_COCKPIT }, NOW);

describe("state", () => {
  test("non configuré tant qu'il n'y a pas de configuration", () => {
    assert.equal(initialState(false).status, "not_configured");
    assert.equal(initialState(true).status, "loading");
  });

  test("une erreur réseau garde la dernière carte (stale)", () => {
    const stale = applyResult(ok, { kind: "network" }, NOW + 1000);
    assert.equal(stale.status, "stale");
    assert.equal(stale.data, FIXTURE_COCKPIT);
    assert.equal(stale.failures, 1);
    assert.equal(applyResult(stale, { kind: "server" }, NOW + 2000).failures, 2);
  });

  test("sans donnée antérieure, une erreur est 'error'", () => {
    assert.equal(applyResult(initialState(true), { kind: "server" }, NOW).status, "error");
  });

  test("un succès remet les échecs à zéro", () => {
    const stale = applyResult(ok, { kind: "network" }, NOW);
    const back = applyResult(stale, { kind: "ok", data: FIXTURE_COCKPIT }, NOW + 5000);
    assert.equal(back.status, "ok");
    assert.equal(back.failures, 0);
    assert.equal(back.fetchedAtMs, NOW + 5000);
  });

  test("401, 403 et 404 effacent les données affichées", () => {
    assert.deepEqual(applyResult(ok, { kind: "unauthorized" }, NOW), {
      status: "reauth",
      data: null,
      failures: 0,
      fetchedAtMs: null,
    });
    assert.equal(applyResult(ok, { kind: "forbidden" }, NOW).data, null);
    assert.equal(applyResult(ok, { kind: "not_found" }, NOW).status, "scope");
  });
});

describe("refresh-policy", () => {
  test("15 min quand tout va bien", () => {
    assert.equal(nextRefreshDelayMs(ok), REFRESH_INTERVAL_MS);
    assert.equal(REFRESH_INTERVAL_MS, 15 * 60_000);
  });

  test("backoff 1, 2, 5, 15 min puis plafonné", () => {
    let state = ok;
    const delays: Array<number | null> = [];
    for (let i = 0; i < 6; i += 1) {
      state = applyResult(state, { kind: "server" }, NOW);
      delays.push(nextRefreshDelayMs(state));
    }
    assert.deepEqual(delays, [60_000, 120_000, 300_000, 900_000, 900_000, 900_000]);
    assert.deepEqual([...BACKOFF_MS], [60_000, 120_000, 300_000, 900_000]);
  });

  test("aucun appel automatique après 401 / 403 / 404 ni sans configuration", () => {
    for (const kind of ["unauthorized", "forbidden", "not_found"] as const) {
      assert.equal(nextRefreshDelayMs(applyResult(ok, { kind }, NOW)), null, kind);
    }
    assert.equal(nextRefreshDelayMs(initialState(false)), null);
  });

  test("à l'activation : appel si données de plus de 5 min", () => {
    assert.equal(shouldRefreshOnActivate(ok, NOW + ACTIVATE_STALE_AFTER_MS), false);
    assert.equal(shouldRefreshOnActivate(ok, NOW + ACTIVATE_STALE_AFTER_MS + 1), true);
    assert.equal(shouldRefreshOnActivate(initialState(true), NOW), true);
    assert.equal(shouldRefreshOnActivate(applyResult(ok, { kind: "unauthorized" }, NOW), NOW + 3_600_000), false);
  });

  test("actualisation manuelle limitée à une par 30 s", () => {
    assert.equal(canManualRefresh(null, NOW), true);
    assert.equal(canManualRefresh(NOW, NOW + 29_999), false);
    assert.equal(canManualRefresh(NOW, NOW + 30_000), true);
  });
});

describe("token-expiry", () => {
  const day = 86_400_000;

  test("avertit à J-14 et expire", () => {
    assert.deepEqual(tokenExpiry(new Date(NOW + 30 * day).toISOString(), NOW), { level: "ok", daysLeft: 30 });
    assert.deepEqual(tokenExpiry(new Date(NOW + 14 * day).toISOString(), NOW), { level: "warning", daysLeft: 14 });
    assert.deepEqual(tokenExpiry(new Date(NOW + 1000).toISOString(), NOW), { level: "warning", daysLeft: 1 });
    assert.deepEqual(tokenExpiry(new Date(NOW).toISOString(), NOW), { level: "expired" });
  });

  test("date absente ou illisible : inconnue, sans avertissement inventé", () => {
    assert.deepEqual(tokenExpiry(null, NOW), { level: "unknown" });
    assert.deepEqual(tokenExpiry("hier", NOW), { level: "unknown" });
  });

  test("expiration recommandée : 60 jours, sous le plafond serveur de 90", () => {
    const iso = recommendedExpiryIso(NOW);
    assert.equal((Date.parse(iso) - NOW) / day, 60);
  });
});
