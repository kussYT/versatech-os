import assert from "node:assert/strict";
import test from "node:test";
import type { SessionUser } from "@/lib/auth/types";
import { fromParisDateTime } from "@/lib/dates";
import type { ApiGrant } from "./access";

const TEST_DATABASE = "vos_api_v1_test";

const userId = "user_cockpit_pg";
const companyAllowedId = "co_cockpit_allowed";
const companyDeniedId = "co_cockpit_denied";
const allowedId = "proj_cockpit_allowed";
const deniedId = "proj_cockpit_denied";

const actor: SessionUser = {
  id: userId,
  name: "Camille Fictive",
  email: "cockpit-pg@example.test",
  role: "MEMBER",
};

function databaseName(url: string | undefined) {
  if (!url) return "";
  try {
    return new URL(url.replace(/^postgres(ql)?:\/\//i, "http://")).pathname.replace(/^\//, "");
  } catch {
    return "";
  }
}

test("cockpit PostgreSQL : jour de Paris, périmètre du jeton, tâches et alertes sites", async () => {
  assert.equal(
    databaseName(process.env.DATABASE_URL),
    TEST_DATABASE,
    `DATABASE_URL doit viser ${TEST_DATABASE}`,
  );

  const { prisma } = await import("@/lib/db/prisma");
  const { readCockpitForApi } = await import("./cockpit");

  const now = new Date("2026-12-03T10:00:00.000Z");
  const projectIds = [allowedId, deniedId];

  async function cleanup() {
    await prisma.calendarEvent.deleteMany({ where: { companyId: { in: [companyAllowedId, companyDeniedId] } } });
    await prisma.calendarEvent.deleteMany({ where: { title: { startsWith: "Cockpit fictif" } } });
    await prisma.task.deleteMany({
      where: { OR: [{ projectId: { in: projectIds } }, { assignedToId: userId }] },
    });
    await prisma.project.deleteMany({ where: { id: { in: projectIds } } });
    await prisma.company.deleteMany({ where: { id: { in: [companyAllowedId, companyDeniedId] } } });
    await prisma.user.deleteMany({ where: { id: userId } });
  }

  try {
    await cleanup();
    await prisma.user.create({
      data: { id: userId, name: actor.name, email: actor.email, role: "MEMBER" },
    });
    await prisma.company.createMany({
      data: [
        { id: companyAllowedId, name: "Cockpit Autorisé Fictif", lifecycleStatus: "CLIENT" },
        { id: companyDeniedId, name: "Cockpit Refusé Fictif", lifecycleStatus: "CLIENT" },
      ],
    });
    await prisma.project.createMany({
      data: [
        { id: allowedId, companyId: companyAllowedId, name: "Site autorisé", status: "COMPLETED" },
        { id: deniedId, companyId: companyDeniedId, name: "Site refusé", status: "COMPLETED" },
      ],
    });

    const meetingAt = (hour: number, projectId: string | null, companyId: string, title: string) => ({
      title,
      type: "MEETING" as const,
      startsAt: fromParisDateTime(2026, 12, 3, hour, 0),
      endsAt: fromParisDateTime(2026, 12, 3, hour, 30),
      companyId,
      projectId,
    });
    const allowedEvent = await prisma.calendarEvent.create({
      data: meetingAt(14, allowedId, companyAllowedId, "Cockpit fictif autorisé"),
    });
    const deniedEvent = await prisma.calendarEvent.create({
      data: meetingAt(15, deniedId, companyDeniedId, "Cockpit fictif refusé"),
    });
    const orphanEvent = await prisma.calendarEvent.create({
      data: meetingAt(16, null, companyDeniedId, "Cockpit fictif sans projet"),
    });
    await prisma.calendarEvent.create({
      data: {
        ...meetingAt(11, allowedId, companyAllowedId, "Cockpit fictif administratif"),
        type: "ADMINISTRATIVE",
      },
    });
    await prisma.calendarEvent.create({
      data: {
        ...meetingAt(9, allowedId, companyAllowedId, "Cockpit fictif de la veille"),
        startsAt: fromParisDateTime(2026, 12, 2, 9, 0),
        endsAt: fromParisDateTime(2026, 12, 2, 9, 30),
      },
    });

    const highAllowed = await prisma.task.create({
      data: { title: "Prioritaire autorisée", priority: "HIGH", projectId: allowedId, companyId: companyAllowedId },
    });
    await prisma.task.create({
      data: { title: "Normale sans échéance", priority: "NORMAL", projectId: allowedId, companyId: companyAllowedId },
    });
    const highDenied = await prisma.task.create({
      data: { title: "Prioritaire refusée", priority: "URGENT", projectId: deniedId, companyId: companyDeniedId },
    });
    const mine = await prisma.task.create({
      data: {
        title: "Perso refusée",
        priority: "NORMAL",
        projectId: deniedId,
        companyId: companyDeniedId,
        assignedToId: userId,
      },
    });
    await prisma.task.create({
      data: { title: "Terminée", status: "DONE", priority: "URGENT", projectId: allowedId, companyId: companyAllowedId },
    });

    const anonymous = await readCockpitForApi({ actor: null, now });
    assert.equal(anonymous.status, 401);

    const session = await readCockpitForApi({ actor, now });
    assert.equal(session.status, 200);
    assert.equal(session.body.ok, true);
    if (!session.body.ok) return;
    assert.equal(session.body.data.civilDate, "2026-12-03");
    assert.equal(session.body.data.timezone, "Europe/Paris");
    const sessionEvents = session.body.data.appointments.items.map((item) => item.id);
    for (const id of [allowedEvent.id, deniedEvent.id, orphanEvent.id]) {
      assert.ok(sessionEvents.includes(id), `rendez-vous ${id} attendu pour la session`);
    }
    assert.equal(
      session.body.data.appointments.items.some((item) => item.title.includes("administratif") || item.title.includes("veille")),
      false,
    );
    const sessionTasks = new Map(session.body.data.tasks.items.map((item) => [item.id, item]));
    assert.ok(sessionTasks.has(highAllowed.id));
    assert.ok(sessionTasks.has(highDenied.id));
    assert.equal(sessionTasks.get(mine.id)?.mine, true);
    assert.equal(sessionTasks.get(highAllowed.id)?.mine, false);
    const sessionAlerts = session.body.data.siteAlerts.items
      .filter((item) => [companyAllowedId, companyDeniedId].includes(item.companyId))
      .map((item) => [item.companyId, item.kind]);
    assert.deepEqual(sessionAlerts.sort(), [
      [companyAllowedId, "live_without_maintenance"],
      [companyDeniedId, "live_without_maintenance"],
    ]);

    const grant: ApiGrant = {
      integrationId: "int_cockpit_pg",
      tokenId: "tok_cockpit_pg",
      operations: ["cockpit.read"],
      projectIds: [allowedId],
    };
    const scoped = await readCockpitForApi({ actor: null, grant, now });
    assert.equal(scoped.status, 200);
    assert.equal(scoped.body.ok, true);
    if (!scoped.body.ok) return;
    assert.deepEqual(scoped.body.data.appointments.items.map((item) => item.id), [allowedEvent.id]);
    assert.equal(scoped.body.data.appointments.count, 1);
    assert.deepEqual(scoped.body.data.tasks.items.map((item) => item.id), [highAllowed.id]);
    assert.equal(scoped.body.data.tasks.items[0]?.mine, false);
    assert.deepEqual(scoped.body.data.siteAlerts.items.map((item) => item.companyId), [companyAllowedId]);

    const empty = await readCockpitForApi({ actor: null, grant: { ...grant, projectIds: [] }, now });
    assert.equal(empty.body.ok, true);
    if (!empty.body.ok) return;
    assert.equal(empty.body.data.appointments.count, 0);
    assert.equal(empty.body.data.tasks.total, 0);
    assert.equal(empty.body.data.siteAlerts.total, 0);
    assert.equal(empty.body.data.plane.total, 0);
    assert.equal(empty.body.data.github.openPullRequests, 0);

    const denied = await readCockpitForApi({
      actor: null,
      grant: { ...grant, operations: ["today.read"] },
      now,
    });
    assert.equal(denied.status, 403);
  } finally {
    await cleanup();
  }
});
