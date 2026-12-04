import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fromParisDateTime } from "@/lib/dates";
import {
  civilDaysUntilParis,
  classifyAvailability,
  monitoringAlerts,
  planIncidentActions,
  sslState,
  type CheckSnapshot,
} from "./evaluate";

const now = fromParisDateTime(2026, 12, 4, 15, 0, 0, 0);
const inDays = (days: number) => fromParisDateTime(2026, 12, 4 + days, 23, 30, 0, 0);

function check(overrides: Partial<CheckSnapshot> = {}): CheckSnapshot {
  return {
    availability: "UP",
    httpStatus: 200,
    sslValid: true,
    sslExpiresAt: inDays(90),
    errorCode: null,
    ...overrides,
  };
}

describe("classifyAvailability", () => {
  it("UP tant que le serveur répond sous 500", () => {
    for (const status of [200, 204, 301, 304, 401, 403, 404, 429]) {
      assert.equal(classifyAvailability(status), "UP", String(status));
    }
  });

  it("DOWN pour 5xx et codes hors plage", () => {
    for (const status of [500, 502, 503, 504, 0, 99, 600]) {
      assert.equal(classifyAvailability(status), "DOWN", String(status));
    }
  });
});

describe("sslState — jours civils Paris", () => {
  it("compte en jours civils, pas en heures", () => {
    assert.equal(civilDaysUntilParis(inDays(14), now), 14);
    assert.equal(civilDaysUntilParis(inDays(0), now), 0);
    assert.equal(civilDaysUntilParis(inDays(-1), now), -1);
  });

  it("seuil strict : 13 j alerte, 14 j non", () => {
    assert.equal(sslState({ sslValid: true, sslExpiresAt: inDays(13) }, now), "expiring");
    assert.equal(sslState({ sslValid: true, sslExpiresAt: inDays(14) }, now), "valid");
  });

  it("expiré, invalide, inconnu", () => {
    assert.equal(sslState({ sslValid: true, sslExpiresAt: inDays(-1) }, now), "expired");
    assert.equal(sslState({ sslValid: false, sslExpiresAt: inDays(60) }, now), "invalid");
    assert.equal(sslState({ sslValid: null, sslExpiresAt: null }, now), "unknown");
  });
});

describe("planIncidentActions", () => {
  it("ouvre un incident DOWN une seule fois", () => {
    const down = check({ availability: "DOWN", httpStatus: 503, sslValid: null, sslExpiresAt: null });
    const first = planIncidentActions(down, [], now);
    assert.deepEqual(first, [{ type: "open", kind: "DOWN", summary: "Site indisponible : HTTP 503." }]);
    assert.deepEqual(planIncidentActions(down, [{ id: "i1", kind: "DOWN" }], now), []);
  });

  it("résume une panne réseau sans statut HTTP", () => {
    const actions = planIncidentActions(
      check({ availability: "DOWN", httpStatus: null, errorCode: "timeout", sslValid: null, sslExpiresAt: null }),
      [],
      now,
    );
    assert.deepEqual(actions, [{ type: "open", kind: "DOWN", summary: "Site injoignable : délai dépassé." }]);
  });

  it("résout le DOWN quand le site répond de nouveau", () => {
    assert.deepEqual(planIncidentActions(check(), [{ id: "i1", kind: "DOWN" }], now), [
      { type: "resolve", incidentId: "i1", kind: "DOWN" },
    ]);
  });

  it("UNKNOWN n'ouvre ni ne ferme rien", () => {
    const unknown = check({ availability: "UNKNOWN", httpStatus: null, sslValid: null, sslExpiresAt: null });
    assert.deepEqual(planIncidentActions(unknown, [{ id: "i1", kind: "DOWN" }], now), []);
  });

  it("ouvre un incident SSL à moins de 14 jours puis le résout après renouvellement", () => {
    const expiring = check({ sslExpiresAt: inDays(5) });
    assert.deepEqual(planIncidentActions(expiring, [], now), [
      { type: "open", kind: "SSL", summary: "Certificat SSL expire dans 5 j." },
    ]);
    assert.deepEqual(planIncidentActions(expiring, [{ id: "s1", kind: "SSL" }], now), []);
    assert.deepEqual(planIncidentActions(check({ sslExpiresAt: inDays(80) }), [{ id: "s1", kind: "SSL" }], now), [
      { type: "resolve", incidentId: "s1", kind: "SSL" },
    ]);
  });

  it("certificat invalide : incident SSL ; non lu (HTTP seul) : pas d'incident SSL", () => {
    assert.deepEqual(planIncidentActions(check({ sslValid: false }), [], now), [
      { type: "open", kind: "SSL", summary: "Certificat SSL invalide." },
    ]);
    const plain = check({ sslValid: null, sslExpiresAt: null });
    assert.deepEqual(planIncidentActions(plain, [{ id: "s1", kind: "SSL" }], now), []);
  });

  it("un contrôle UNKNOWN ne touche pas aux incidents SSL, même avec un certificat renseigné", () => {
    const refused = check({ availability: "UNKNOWN", httpStatus: null, sslValid: true, sslExpiresAt: inDays(90) });
    assert.deepEqual(planIncidentActions(refused, [{ id: "s1", kind: "SSL" }], now), []);
    const expiring = check({ availability: "UNKNOWN", httpStatus: null, sslValid: true, sslExpiresAt: inDays(3) });
    assert.deepEqual(planIncidentActions(expiring, [], now), []);
  });

  it("DOWN et SSL indépendants", () => {
    const both = check({ availability: "DOWN", httpStatus: 500, sslExpiresAt: inDays(2) });
    assert.deepEqual(
      planIncidentActions(both, [], now).map((action) => (action.type === "open" ? action.kind : "x")),
      ["DOWN", "SSL"],
    );
  });
});

describe("monitoringAlerts", () => {
  it("aucune alerte sans contrôle ou quand tout va bien", () => {
    assert.deepEqual(monitoringAlerts(null, now), []);
    assert.deepEqual(monitoringAlerts(check(), now), []);
  });

  it("DOWN et SSL < 14 j", () => {
    const alerts = monitoringAlerts(
      check({ availability: "DOWN", httpStatus: 502, sslExpiresAt: inDays(13) }),
      now,
    );
    assert.deepEqual(
      alerts.map((alert) => alert.kind),
      ["down", "ssl"],
    );
  });
});
