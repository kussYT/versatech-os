import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fromParisDateTime } from "@/lib/dates";
import { buildMonitoringView, MONITORING_INCIDENT_LIMIT } from "./view";

const now = fromParisDateTime(2026, 12, 4, 15, 0, 0, 0);

describe("buildMonitoringView", () => {
  it("sans contrôle : UNKNOWN, incidents conservés", () => {
    const view = buildMonitoringView(null, [], now);
    assert.equal(view.availability, "UNKNOWN");
    assert.equal(view.lastCheckedAt, null);
    assert.deepEqual(view.alerts, []);
  });

  it("remplit tous les champs du dernier contrôle en ISO", () => {
    const checkedAt = fromParisDateTime(2026, 12, 4, 14, 55, 0, 0);
    const sslExpiresAt = fromParisDateTime(2026, 12, 10, 12, 0, 0, 0);
    const view = buildMonitoringView(
      {
        httpStatus: 200,
        availability: "UP",
        sslValid: true,
        sslExpiresAt,
        responseTimeMs: 210,
        errorCode: null,
        checkedAt,
      },
      [],
      now,
    );

    assert.equal(view.httpStatus, 200);
    assert.equal(view.availability, "UP");
    assert.equal(view.sslValid, true);
    assert.equal(view.sslExpiresAt, sslExpiresAt.toISOString());
    assert.equal(view.responseTimeMs, 210);
    assert.equal(view.lastCheckedAt, checkedAt.toISOString());
    assert.deepEqual(
      view.alerts.map((alert) => alert.kind),
      ["ssl"],
    );
  });

  it("incidents ouverts d'abord, puis les plus récents, bornés", () => {
    const incidents = Array.from({ length: MONITORING_INCIDENT_LIMIT + 3 }, (_, index) => ({
      id: `i${index}`,
      kind: "DOWN" as const,
      startedAt: fromParisDateTime(2026, 11, 1 + index, 10, 0, 0, 0),
      resolvedAt: index === 0 ? null : fromParisDateTime(2026, 11, 1 + index, 11, 0, 0, 0),
      summary: "Site indisponible : HTTP 503.",
    }));
    const view = buildMonitoringView(null, incidents, now);

    assert.equal(view.incidents.length, MONITORING_INCIDENT_LIMIT);
    assert.equal(view.incidents[0]?.id, "i0");
    assert.equal(view.incidents[0]?.resolvedAt, null);
    assert.equal(view.incidents[1]?.id, `i${MONITORING_INCIDENT_LIMIT + 2}`);
  });
});
