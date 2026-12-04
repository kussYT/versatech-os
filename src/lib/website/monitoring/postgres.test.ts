import assert from "node:assert/strict";
import test from "node:test";
import type { ProbeResult } from "./evaluate";

const TEST_DATABASE = "vos_api_v1_test";
const companyId = "co_monitoring_pg_a";
const otherCompanyId = "co_monitoring_pg_b";

function databaseName(url: string | undefined) {
  if (!url) return "";
  try {
    return new URL(url.replace(/^postgres(ql)?:\/\//i, "http://")).pathname.replace(/^\//, "");
  } catch {
    return "";
  }
}

function result(overrides: Partial<ProbeResult> = {}): ProbeResult {
  return {
    httpStatus: 200,
    availability: "UP",
    sslValid: true,
    sslExpiresAt: new Date("2027-06-01T12:00:00.000Z"),
    responseTimeMs: 120,
    errorCode: null,
    ...overrides,
  };
}

// Les entreprises de ce test n'ont ni site ni projet : elles restent hors « État des sites »
// et ne perturbent pas les tests PostgreSQL concurrents (cockpit).
test("monitoring PostgreSQL : historique, incidents DOWN/SSL, ActivityLog et lecture du dernier état", async () => {
  assert.equal(databaseName(process.env.DATABASE_URL), TEST_DATABASE, `DATABASE_URL doit viser ${TEST_DATABASE}`);

  const { prisma } = await import("@/lib/db/prisma");
  const { loadLatestChecks, loadMonitoringByCompany, recordWebsiteCheck } = await import("./store");

  const ids = [companyId, otherCompanyId];

  async function cleanup() {
    await prisma.activityLog.deleteMany({ where: { entityType: "Company", entityId: { in: ids } } });
    await prisma.company.deleteMany({ where: { id: { in: ids } } });
  }

  const at = (minutes: number) => new Date(Date.UTC(2026, 11, 4, 10, minutes, 0));
  const url = "https://client-fictif.example/";

  try {
    await cleanup();
    await prisma.company.createMany({
      data: [
        { id: companyId, name: "Monitoring Fictif A", lifecycleStatus: "CLIENT" },
        { id: otherCompanyId, name: "Monitoring Fictif B", lifecycleStatus: "CLIENT" },
      ],
    });

    const first = await recordWebsiteCheck({ companyId, url, result: result(), checkedAt: at(0) });
    assert.deepEqual(first, []);

    const down = await recordWebsiteCheck({
      companyId,
      url,
      result: result({ httpStatus: 503, availability: "DOWN", sslValid: null, sslExpiresAt: null }),
      checkedAt: at(10),
    });
    assert.deepEqual(down.map((action) => action.type === "open" && action.kind), ["DOWN"]);

    const stillDown = await recordWebsiteCheck({
      companyId,
      url,
      result: result({ httpStatus: 503, availability: "DOWN", sslValid: null, sslExpiresAt: null }),
      checkedAt: at(20),
    });
    assert.deepEqual(stillDown, []);

    const open = await prisma.websiteIncident.findMany({ where: { companyId, resolvedAt: null } });
    assert.equal(open.length, 1);
    assert.equal(open[0]?.kind, "DOWN");
    assert.equal(open[0]?.startedAt.toISOString(), at(10).toISOString());

    const recovered = await recordWebsiteCheck({
      companyId,
      url,
      result: result({ sslExpiresAt: new Date("2026-12-10T12:00:00.000Z") }),
      checkedAt: at(30),
    });
    assert.deepEqual(
      recovered.map((action) => `${action.type}:${action.kind}`).sort(),
      ["open:SSL", "resolve:DOWN"],
    );

    const checks = await prisma.websiteCheck.findMany({ where: { companyId }, orderBy: { checkedAt: "asc" } });
    assert.equal(checks.length, 4);
    assert.equal(checks[1]?.availability, "DOWN");
    assert.equal(checks[1]?.httpStatus, 503);
    assert.equal(checks[3]?.sslExpiresAt?.toISOString(), "2026-12-10T12:00:00.000Z");
    assert.equal(checks[3]?.responseTimeMs, 120);

    await recordWebsiteCheck({
      companyId: otherCompanyId,
      url,
      result: result({ availability: "UNKNOWN", httpStatus: null, errorCode: "blocked_url", sslValid: null, sslExpiresAt: null }),
      checkedAt: at(5),
    });

    const latest = await loadLatestChecks(ids);
    assert.equal(latest.get(companyId)?.checkedAt.toISOString(), at(30).toISOString());
    assert.equal(latest.get(otherCompanyId)?.availability, "UNKNOWN");

    const now = new Date(Date.UTC(2026, 11, 4, 10, 45, 0));
    const views = await loadMonitoringByCompany(ids, now);
    const view = views.get(companyId);
    assert.equal(view?.availability, "UP");
    assert.equal(view?.lastCheckedAt, at(30).toISOString());
    assert.deepEqual(view?.alerts.map((alert) => alert.kind), ["ssl"]);
    assert.deepEqual(
      view?.incidents.map((incident) => [incident.kind, incident.resolvedAt !== null]),
      [
        ["SSL", false],
        ["DOWN", true],
      ],
    );
    assert.equal(views.get(otherCompanyId)?.availability, "UNKNOWN");

    const journal = await prisma.activityLog.findMany({
      where: { entityType: "Company", entityId: companyId },
      orderBy: { createdAt: "asc" },
    });
    assert.deepEqual(
      journal.map((entry) => entry.action).sort(),
      ["website.incident_opened", "website.incident_opened", "website.incident_resolved"],
    );
    assert.ok(journal.every((entry) => entry.actorId === null));
  } finally {
    await cleanup();
    await prisma.$disconnect();
  }
});
