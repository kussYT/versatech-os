import assert from "node:assert/strict";
import test from "node:test";
import type { SessionUser } from "@/lib/auth/types";
import { fromParisDateTime } from "@/lib/dates";

const TEST_DATABASE = "vos_api_v1_test";

const userId = "user_vos_api_v1";
const companyId = "co_vos_api_unica";
const vitrineId = "proj_vos_api_vitrine";
const maintenanceId = "proj_vos_api_maintenance";
const tourId = "tour_vos_api_v1";

const replayKey = "7de6bd7f8ea1491cb0d736bd6a385b62";
const concurrentKey = "c2fd3dacc3c34ea98986a1de6b48f798";

const actor: SessionUser = {
  id: userId,
  name: "Camille Fictive",
  email: "vos-api-v1@example.test",
  role: "ADMIN",
};

function databaseName(url: string | undefined) {
  if (!url) return "";
  try {
    return new URL(url.replace(/^postgres(ql)?:\/\//i, "http://")).pathname.replace(/^\//, "");
  } catch {
    return "";
  }
}

test("contrat PostgreSQL : idempotence, notes, journée et minuit de Paris", async () => {
  assert.equal(
    databaseName(process.env.DATABASE_URL),
    TEST_DATABASE,
    `DATABASE_URL doit viser ${TEST_DATABASE}`,
  );

  const { prisma } = await import("@/lib/db/prisma");
  const { searchProjectsForApi } = await import("./search");
  const { createTaskForApi } = await import("./tasks");
  const { addProjectNoteForApi } = await import("./notes");
  const { readTodayForApi } = await import("./today");

  const midnight = fromParisDateTime(2026, 12, 3, 0, 0, 0, 0);
  const beforeMidnight = new Date(midnight.getTime() - 1);
  const dueAt = new Date(midnight.getTime() - 1);

  async function cleanup() {
    await prisma.activityLog.deleteMany({ where: { actorId: userId } });
    await prisma.projectNote.deleteMany({
      where: { projectId: { in: [vitrineId, maintenanceId] } },
    });
    await prisma.calendarEvent.deleteMany({ where: { companyId } });
    await prisma.task.deleteMany({
      where: { OR: [{ projectId: { in: [vitrineId, maintenanceId] } }, { assignedToId: userId }] },
    });
    await prisma.tour.deleteMany({ where: { OR: [{ id: tourId }, { createdById: userId }] } });
    await prisma.project.deleteMany({ where: { id: { in: [vitrineId, maintenanceId] } } });
    await prisma.company.deleteMany({ where: { id: companyId } });
    await prisma.user.deleteMany({ where: { id: userId } });
  }

  try {
    await cleanup();

    const anonymous = await createTaskForApi({
      actor: null,
      projectId: vitrineId,
      body: { title: "Interdit", requestId: replayKey },
    });
    assert.equal(anonymous.status, 401);

    const guest = await addProjectNoteForApi({
      actor: { ...actor, role: "GUEST" as SessionUser["role"] },
      projectId: maintenanceId,
      body: { body: "Ne doit pas s'écrire." },
    });
    assert.equal(guest.status, 403);
    assert.equal(await prisma.projectNote.count({ where: { authorId: userId } }), 0);

    const empty = await readTodayForApi({ actor, now: midnight });
    assert.equal(empty.status, 200);
    assert.equal(empty.body.ok, true);
    if (empty.body.ok) {
      assert.equal(empty.body.data.empty, true);
      assert.equal(empty.body.data.appointments, 0);
      assert.deepEqual(empty.body.data.activeProjects, []);
      assert.equal(empty.body.data.civilDate, "2026-12-03");
      assert.equal(empty.body.data.timezone, "Europe/Paris");
    }

    await prisma.user.create({
      data: { id: userId, name: actor.name, email: actor.email, role: "ADMIN" },
    });
    await prisma.company.create({
      data: { id: companyId, name: "Unica Fictif", lifecycleStatus: "CLIENT" },
    });
    await prisma.project.createMany({
      data: [
        { id: vitrineId, companyId, name: "Vitrine Unica", status: "ACTIVE" },
        { id: maintenanceId, companyId, name: "Maintenance Unica", status: "ACTIVE" },
      ],
    });

    const ambiguous = await searchProjectsForApi({ actor, query: "Unica" });
    assert.equal(ambiguous.status, 200);
    assert.equal(ambiguous.body.ok, true);
    if (ambiguous.body.ok) {
      assert.equal(ambiguous.body.data.status, "ambiguous");
      assert.equal(ambiguous.body.data.selectionRequired, true);
      assert.deepEqual(
        ambiguous.body.data.projects.map((project) => project.id).sort(),
        [maintenanceId, vitrineId].sort(),
      );
    }
    const unique = await searchProjectsForApi({ actor, query: "Maintenance Unica" });
    assert.equal(unique.body.ok, true);
    if (unique.body.ok) {
      assert.equal(unique.body.data.status, "unique");
      assert.equal(unique.body.data.selectionRequired, false);
      assert.equal(unique.body.data.projects[0]?.id, maintenanceId);
    }

    const missing = await createTaskForApi({
      actor,
      projectId: "proj_vos_api_absent",
      body: { title: "Préparer le point fictif", requestId: replayKey },
    });
    assert.equal(missing.status, 404);
    assert.equal(await prisma.task.count({ where: { assignedToId: userId } }), 0);

    const taskBody = {
      title: "Préparer le point fictif",
      requestId: replayKey,
      priority: "URGENT",
      dueAt: dueAt.toISOString(),
    };
    const created = await createTaskForApi({ actor, projectId: vitrineId, body: taskBody });
    const replayed = await createTaskForApi({ actor, projectId: vitrineId, body: taskBody });
    assert.equal(created.status, 200);
    assert.equal(replayed.status, 200);
    assert.equal(created.body.ok && replayed.body.ok, true);
    if (!created.body.ok || !replayed.body.ok) return;
    assert.equal(replayed.body.data.taskId, created.body.data.taskId);
    assert.equal(created.body.data.projectId, vitrineId);
    assert.equal(created.body.data.companyId, companyId);
    assert.equal(
      await prisma.activityLog.count({
        where: { actorId: userId, entityId: created.body.data.taskId, action: "task.created" },
      }),
      1,
    );

    const conflict = await createTaskForApi({
      actor,
      projectId: vitrineId,
      body: { ...taskBody, title: "Autre tâche fictive" },
    });
    assert.equal(conflict.status, 409);
    assert.equal(await prisma.task.count({ where: { id: created.body.data.taskId } }), 1);
    assert.equal(
      await prisma.activityLog.count({
        where: { entityId: created.body.data.taskId, action: "task.created" },
      }),
      1,
    );

    const concurrentBody = { title: "Tâche concurrente fictive", requestId: concurrentKey };
    const [left, right] = await Promise.all([
      createTaskForApi({ actor, projectId: vitrineId, body: concurrentBody }),
      createTaskForApi({ actor, projectId: vitrineId, body: concurrentBody }),
    ]);
    assert.equal(left.status, 200);
    assert.equal(right.status, 200);
    assert.equal(left.body.ok && right.body.ok, true);
    if (!left.body.ok || !right.body.ok) return;
    assert.equal(left.body.data.taskId, right.body.data.taskId);
    assert.equal(await prisma.task.count({ where: { id: left.body.data.taskId } }), 1);
    assert.equal(
      await prisma.activityLog.count({
        where: { actorId: userId, entityId: left.body.data.taskId, action: "task.created" },
      }),
      1,
    );

    const note = await addProjectNoteForApi({
      actor,
      projectId: maintenanceId,
      body: { body: "Compte rendu fictif de maintenance." },
    });
    assert.equal(note.status, 200);
    assert.equal(note.body.ok, true);
    if (!note.body.ok) return;
    assert.equal(note.body.data.projectId, maintenanceId);
    const maintenanceNotes = await prisma.projectNote.findMany({ where: { projectId: maintenanceId } });
    const vitrineNotes = await prisma.projectNote.findMany({ where: { projectId: vitrineId } });
    assert.equal(maintenanceNotes.length, 1);
    assert.equal(maintenanceNotes[0]?.body, "Compte rendu fictif de maintenance.");
    assert.equal(vitrineNotes.length, 0);
    const noteLog = await prisma.activityLog.findFirst({
      where: { actorId: userId, entityId: note.body.data.noteId, action: "project.note_added" },
    });
    assert.equal(noteLog?.entityType, "ProjectNote");
    assert.deepEqual(noteLog?.metadata, { projectId: maintenanceId });

    await prisma.calendarEvent.createMany({
      data: [
        {
          title: "Point fictif qui se termine à minuit",
          type: "MEETING",
          startsAt: fromParisDateTime(2026, 12, 2, 23, 30),
          endsAt: midnight,
          companyId,
          projectId: vitrineId,
        },
        {
          title: "Point fictif de 00:10",
          type: "MEETING",
          startsAt: fromParisDateTime(2026, 12, 3, 0, 10),
          endsAt: fromParisDateTime(2026, 12, 3, 0, 40),
          companyId,
          projectId: vitrineId,
        },
        {
          title: "Point administratif fictif",
          type: "ADMINISTRATIVE",
          startsAt: fromParisDateTime(2026, 12, 3, 10, 0),
          endsAt: fromParisDateTime(2026, 12, 3, 10, 30),
          companyId,
          projectId: vitrineId,
        },
      ],
    });
    await prisma.tour.create({
      data: {
        id: tourId,
        date: midnight,
        createdById: userId,
        stops: { create: { companyId, order: 1, notes: "Visite fictive du quai" } },
      },
    });
    assert.equal(await prisma.tourStop.count({ where: { tourId } }), 1);

    const stillYesterday = await readTodayForApi({ actor, now: beforeMidnight });
    assert.equal(stillYesterday.body.ok, true);
    if (stillYesterday.body.ok) {
      assert.equal(stillYesterday.body.data.civilDate, "2026-12-02");
      assert.equal(stillYesterday.body.data.appointments, 1);
      const project = stillYesterday.body.data.activeProjects.find((item) => item.id === vitrineId);
      assert.equal(project?.nextAction?.title, "Préparer le point fictif");
      assert.equal(project?.nextAction?.timing, "today");
    }

    const today = await readTodayForApi({ actor, now: midnight });
    assert.equal(today.body.ok, true);
    if (!today.body.ok) return;
    assert.equal(today.body.data.civilDate, "2026-12-03");
    assert.equal(today.body.data.timezone, "Europe/Paris");
    assert.equal(today.body.data.empty, false);
    assert.equal(today.body.data.appointments, 1);
    const withTask = today.body.data.activeProjects.find((item) => item.id === vitrineId);
    const withoutTask = today.body.data.activeProjects.find((item) => item.id === maintenanceId);
    assert.equal(withTask?.nextAction?.timing, "overdue");
    assert.equal(withTask?.nextAction?.priority, "URGENT");
    assert.equal(withTask?.nextAction?.dueAt, dueAt.toISOString());
    assert.equal(withoutTask?.nextAction, null);
    assert.equal(midnight.toISOString(), "2026-12-02T23:00:00.000Z");
  } finally {
    await cleanup();
  }
});

test("jeton Bearer : périmètre, rejeu et révocation", async () => {
  assert.equal(databaseName(process.env.DATABASE_URL), TEST_DATABASE, `DATABASE_URL doit viser ${TEST_DATABASE}`);

  const { prisma } = await import("@/lib/db/prisma");
  const { issueApiToken, revokeApiToken, authenticateApiToken } = await import("./tokens");
  const { hashApiToken, generateApiToken } = await import("./token-format");
  const { searchProjectsForApi } = await import("./search");
  const { createTaskForApi } = await import("./tasks");
  const { addProjectNoteForApi } = await import("./notes");
  const { readTodayForApi } = await import("./today");

  const adminId = "user_vos_api_token_admin";
  const companyId = "co_vos_api_token";
  const allowedId = "proj_vos_api_token_allowed";
  const deniedId = "proj_vos_api_token_denied";
  const replayKey = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
  const admin = {
    id: adminId,
    name: "Admin Fictif",
    email: "vos-api-token-admin@example.test",
    role: "ADMIN" as const,
  };

  async function cleanup() {
    const integrations = await prisma.apiIntegration.findMany({
      where: { name: "Codex fictif" },
      select: { id: true },
    });
    const integrationIds = integrations.map((item) => item.id);
    if (integrationIds.length > 0) {
      await prisma.activityLog.deleteMany({ where: { integrationId: { in: integrationIds } } });
      await prisma.apiAccessToken.deleteMany({ where: { integrationId: { in: integrationIds } } });
      await prisma.projectNote.deleteMany({ where: { integrationId: { in: integrationIds } } });
      await prisma.apiIntegration.deleteMany({ where: { id: { in: integrationIds } } });
    }
    await prisma.activityLog.deleteMany({ where: { actorId: adminId } });
    await prisma.calendarEvent.deleteMany({ where: { companyId } });
    await prisma.task.deleteMany({ where: { projectId: { in: [allowedId, deniedId] } } });
    await prisma.projectNote.deleteMany({ where: { projectId: { in: [allowedId, deniedId] } } });
    await prisma.project.deleteMany({ where: { id: { in: [allowedId, deniedId] } } });
    await prisma.company.deleteMany({ where: { id: companyId } });
    await prisma.user.deleteMany({ where: { id: adminId } });
  }

  try {
    await cleanup();
    const memberDenied = await issueApiToken({
      admin: { ...admin, role: "MEMBER" },
      integrationName: "Codex fictif",
      label: "Pilote",
      expiresAt: new Date(Date.now() + 86_400_000),
      operations: ["projects.search"],
      projectIds: [],
    });
    assert.equal(memberDenied.ok, false);

    await prisma.user.create({ data: { id: adminId, name: admin.name, email: admin.email, role: "ADMIN" } });
    await prisma.company.create({ data: { id: companyId, name: "Codex Fictif", lifecycleStatus: "CLIENT" } });
    await prisma.project.createMany({
      data: [
        { id: allowedId, companyId, name: "Vitrine Codex", status: "ACTIVE" },
        { id: deniedId, companyId, name: "Maintenance Codex", status: "ACTIVE" },
      ],
    });

    const issued = await issueApiToken({
      admin,
      integrationName: "Codex fictif",
      label: "Pilote",
      expiresAt: new Date(Date.now() + 2 * 86_400_000),
      operations: ["projects.search", "tasks.create", "notes.create", "today.read"],
      projectIds: [allowedId],
    });
    assert.equal(issued.ok, true);
    if (!issued.ok) return;
    const token = issued.data.token;
    const stored = await prisma.apiAccessToken.findUnique({ where: { id: issued.data.tokenId } });
    assert.equal(stored?.tokenHash, hashApiToken(token));
    assert.notEqual(stored?.tokenHash, token);
    const issuedLogs = await prisma.activityLog.findMany({
      where: { entityId: issued.data.tokenId, action: "api_token.issued" },
    });
    assert.equal(issuedLogs.length, 1);
    assert.equal(JSON.stringify(issuedLogs).includes(token), false);
    assert.equal(JSON.stringify(stored).includes(token), false);

    const auth = await authenticateApiToken(token);
    assert.equal(auth.ok, true);

    const grant = auth.ok ? auth.grant : null;
    assert.ok(grant);
    if (!grant) return;

    const search = await searchProjectsForApi({ actor: null, grant, query: "Codex" });
    assert.equal(search.status, 200);
    assert.equal(search.body.ok, true);
    if (search.body.ok) {
      assert.equal(search.body.data.status, "unique");
      assert.deepEqual(search.body.data.projects.map((project) => project.id), [allowedId]);
    }

    const outside = await createTaskForApi({
      actor: null,
      grant,
      projectId: deniedId,
      body: { title: "Hors périmètre", requestId: replayKey },
    });
    assert.equal(outside.status, 403);
    assert.equal(await prisma.task.count({ where: { projectId: deniedId } }), 0);

    const body = { title: "Préparer le pilote fictif", requestId: replayKey, priority: "NORMAL" };
    const created = await createTaskForApi({ actor: null, grant, projectId: allowedId, body });
    const replayed = await createTaskForApi({ actor: null, grant, projectId: allowedId, body });
    assert.equal(created.status, 200);
    assert.equal(replayed.status, 200);
    assert.equal(created.body.ok && replayed.body.ok, true);
    if (!created.body.ok || !replayed.body.ok) return;
    assert.equal(created.body.data.taskId, replayed.body.data.taskId);
    assert.equal(await prisma.task.count({ where: { id: created.body.data.taskId } }), 1);
    const taskLogs = await prisma.activityLog.findMany({
      where: { entityId: created.body.data.taskId, action: "task.created" },
    });
    assert.equal(taskLogs.length, 1);
    assert.equal(taskLogs[0]?.actorId, null);
    assert.equal(taskLogs[0]?.integrationId, issued.data.integrationId);

    const conflict = await createTaskForApi({
      actor: null,
      grant,
      projectId: allowedId,
      body: { ...body, title: "Autre contenu fictif" },
    });
    assert.equal(conflict.status, 409);
    assert.equal(
      await prisma.activityLog.count({ where: { entityId: created.body.data.taskId, action: "task.created" } }),
      1,
    );

    const note = await addProjectNoteForApi({
      actor: null,
      grant,
      projectId: allowedId,
      body: { body: "Note fictive du pilote." },
    });
    assert.equal(note.status, 200);
    assert.equal(await prisma.projectNote.count({ where: { projectId: allowedId, integrationId: issued.data.integrationId } }), 1);
    assert.equal(await prisma.projectNote.count({ where: { projectId: deniedId } }), 0);
    const noteLog = await prisma.activityLog.findFirst({
      where: { action: "project.note_added", integrationId: issued.data.integrationId },
    });
    assert.equal(noteLog?.actorId, null);

    const noon = fromParisDateTime(2026, 12, 3, 12, 0);
    await prisma.calendarEvent.createMany({
      data: [
        {
          title: "RDV hors périmètre",
          type: "MEETING",
          startsAt: fromParisDateTime(2026, 12, 3, 11, 0),
          endsAt: fromParisDateTime(2026, 12, 3, 11, 30),
          projectId: deniedId,
          companyId,
        },
        {
          title: "RDV dans le périmètre",
          type: "MEETING",
          startsAt: fromParisDateTime(2026, 12, 3, 15, 0),
          endsAt: fromParisDateTime(2026, 12, 3, 15, 30),
          projectId: allowedId,
          companyId,
        },
        {
          title: "Point administratif dans le périmètre",
          type: "ADMINISTRATIVE",
          startsAt: fromParisDateTime(2026, 12, 3, 16, 0),
          endsAt: fromParisDateTime(2026, 12, 3, 16, 30),
          projectId: allowedId,
          companyId,
        },
      ],
    });
    const today = await readTodayForApi({ actor: null, grant, now: noon });
    assert.equal(today.status, 200);
    assert.equal(today.body.ok, true);
    if (today.body.ok) {
      assert.equal(today.body.data.civilDate, "2026-12-03");
      assert.equal(today.body.data.timezone, "Europe/Paris");
      assert.equal(today.body.data.appointments, 1);
      assert.deepEqual(today.body.data.activeProjects.map((project) => project.id), [allowedId]);
    }

    const revoked = await revokeApiToken({ admin, tokenId: issued.data.tokenId });
    assert.equal(revoked.ok, true);
    assert.equal((await authenticateApiToken(token)).ok, false);
    assert.equal((await authenticateApiToken(token) as { reason?: string }).reason, "revoked");

    const expired = await issueApiToken({
      admin,
      integrationName: "Codex fictif",
      label: "Expiré",
      expiresAt: new Date(Date.now() + 3_600_000),
      operations: ["today.read"],
      projectIds: [allowedId],
    });
    assert.equal(expired.ok, true);
    if (!expired.ok) return;
    await prisma.apiAccessToken.update({
      where: { id: expired.data.tokenId },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    const expiredAuth = await authenticateApiToken(expired.data.token);
    assert.equal(expiredAuth.ok, false);
    if (!expiredAuth.ok) assert.equal(expiredAuth.reason, "expired");
    assert.equal((await authenticateApiToken(generateApiToken())).ok, false);
  } finally {
    await cleanup();
  }
});
