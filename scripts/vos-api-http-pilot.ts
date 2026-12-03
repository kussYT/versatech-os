import { prisma } from "../src/lib/db/prisma";
import { createSessionToken } from "../src/lib/auth/token";
import { getAuthSecret, SESSION_COOKIE_NAME, SESSION_TTL_SECONDS } from "../src/lib/auth/config";
import { fromParisDateTime } from "../src/lib/dates";
import { generateApiToken } from "../src/lib/vos-api/token-format";
import { issueApiToken, revokeApiToken } from "../src/lib/vos-api/tokens";

const base = process.env.VOS_API_BASE_URL ?? "http://127.0.0.1:3102";
const adminId = "user_vos_api_http_admin";
const companyId = "co_vos_api_http";
const allowedId = "proj_vos_api_http_allowed";
const deniedId = "proj_vos_api_http_denied";
const replayKey = "b7c6d5e4f302918a7b6c5d4e3f201918";

const admin = {
  id: adminId,
  name: "Admin HTTP Fictif",
  email: "vos-api-http-admin@example.test",
  role: "ADMIN" as const,
};

type Body = { ok?: boolean; code?: string; message?: string; data?: Record<string, unknown> };

async function call(path: string, init: RequestInit = {}): Promise<{ status: number; body: Body }> {
  const response = await fetch(`${base}${path}`, init);
  const body = (await response.json()) as Body;
  return { status: response.status, body };
}

function check(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(message);
  }
}

async function cleanup() {
  const integrations = await prisma.apiIntegration.findMany({
    where: { name: "Codex HTTP fictif" },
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

async function main() {
  const database = new URL(process.env.DATABASE_URL?.replace(/^postgres(ql)?:\/\//i, "http://") ?? "http://localhost/")
    .pathname.replace(/^\//, "");
  if (database !== "vos_api_v1_test") {
    throw new Error("HTTP pilot refuses to run outside vos_api_v1_test.");
  }

  await cleanup();
  await prisma.user.create({ data: { id: adminId, name: admin.name, email: admin.email, role: "ADMIN" } });
  await prisma.company.create({ data: { id: companyId, name: "Codex HTTP Fictif", lifecycleStatus: "CLIENT" } });
  await prisma.project.createMany({
    data: [
      { id: allowedId, companyId, name: "Vitrine HTTP", status: "ACTIVE" },
      { id: deniedId, companyId, name: "Maintenance HTTP", status: "ACTIVE" },
    ],
  });
  await prisma.calendarEvent.createMany({
    data: [
      {
        title: "RDV hors périmètre",
        type: "MEETING",
        startsAt: fromParisDateTime(2026, 12, 3, 9, 0),
        endsAt: fromParisDateTime(2026, 12, 3, 9, 30),
        projectId: deniedId,
        companyId,
      },
      {
        title: "RDV dans le périmètre",
        type: "MEETING",
        startsAt: fromParisDateTime(2026, 12, 3, 18, 0),
        endsAt: fromParisDateTime(2026, 12, 3, 18, 30),
        projectId: allowedId,
        companyId,
      },
    ],
  });

  const issued = await issueApiToken({
    admin,
    integrationName: "Codex HTTP fictif",
    label: "Pilote HTTP",
    expiresAt: new Date(Date.now() + 2 * 86_400_000),
    operations: ["projects.search", "tasks.create", "notes.create", "today.read"],
    projectIds: [allowedId],
  });
  check(issued.ok, "émission du jeton");
  if (!issued.ok) return;
  const token = issued.data.token;
  const auth = { authorization: `Bearer ${token}` };

  const limited = await issueApiToken({
    admin,
    integrationName: "Codex HTTP fictif",
    label: "Lecture seule",
    expiresAt: new Date(Date.now() + 86_400_000),
    operations: ["projects.search"],
    projectIds: [allowedId],
  });
  check(limited.ok, "émission du jeton lecture seule");
  if (!limited.ok) return;

  const expired = await issueApiToken({
    admin,
    integrationName: "Codex HTTP fictif",
    label: "Expiré",
    expiresAt: new Date(Date.now() + 3_600_000),
    operations: ["projects.search"],
    projectIds: [allowedId],
  });
  check(expired.ok, "émission du jeton à expirer");
  if (!expired.ok) return;
  await prisma.apiAccessToken.update({
    where: { id: expired.data.tokenId },
    data: { expiresAt: new Date(Date.now() - 60_000) },
  });

  const anonymous = await call(`/api/v1/projects/search?q=HTTP`);
  check(anonymous.status === 401 && anonymous.body.code === "AUTH_REQUIRED", "sans jeton");

  const invalid = await call(`/api/v1/projects/search?q=HTTP`, {
    headers: { authorization: `Bearer ${generateApiToken()}` },
  });
  check(invalid.status === 401 && invalid.body.message === "Jeton invalide.", "jeton inconnu");

  const malformed = await call("/api/v1/today", { headers: { authorization: "Bearer no" } });
  check(malformed.status === 401 && malformed.body.message === "Jeton invalide.", "jeton mal formé");

  const expiredCall = await call("/api/v1/today", {
    headers: { authorization: `Bearer ${expired.data.token}` },
  });
  check(expiredCall.status === 401 && expiredCall.body.message === "Jeton expiré.", "jeton expiré");

  const session = await createSessionToken(adminId, 0, getAuthSecret(), SESSION_TTL_SECONDS);
  const cookieAndBadBearer = await call("/api/v1/today", {
    headers: {
      cookie: `${SESSION_COOKIE_NAME}=${session}`,
      authorization: `Bearer ${generateApiToken()}`,
    },
  });
  check(cookieAndBadBearer.status === 401 && cookieAndBadBearer.body.message === "Jeton invalide.", "bearer invalide malgré le cookie");

  const cookieOnly = await call("/api/v1/projects/search?q=HTTP", {
    headers: { cookie: `${SESSION_COOKIE_NAME}=${session}` },
  });
  check(cookieOnly.status === 200 && cookieOnly.body.ok === true, "cookie navigateur");
  const cookieProjects = (cookieOnly.body.data?.projects as { id: string }[] | undefined) ?? [];
  check(cookieProjects.length === 2, "le cookie voit les deux projets fictifs");

  const search = await call("/api/v1/projects/search?q=HTTP", { headers: auth });
  check(search.status === 200 && search.body.data?.status === "unique", "recherche dans le périmètre");
  const found = (search.body.data?.projects as { id: string }[] | undefined) ?? [];
  check(found.length === 1 && found[0]?.id === allowedId, "un seul projet autorisé");

  const readOnlyTask = await call(`/api/v1/projects/${allowedId}/tasks`, {
    method: "POST",
    headers: { authorization: `Bearer ${limited.data.token}`, "content-type": "application/json" },
    body: JSON.stringify({ title: "Interdit", requestId: replayKey }),
  });
  check(readOnlyTask.status === 403 && readOnlyTask.body.code === "FORBIDDEN", "opération absente du jeton");

  const outside = await call(`/api/v1/projects/${deniedId}/tasks`, {
    method: "POST",
    headers: { ...auth, "content-type": "application/json" },
    body: JSON.stringify({ title: "Hors périmètre", requestId: replayKey }),
  });
  check(outside.status === 403 && outside.body.code === "FORBIDDEN", "projet hors périmètre");

  const payload = { title: "Préparer le pilote HTTP", requestId: replayKey, priority: "NORMAL" };
  const created = await call(`/api/v1/projects/${allowedId}/tasks`, {
    method: "POST",
    headers: { ...auth, "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const replayed = await call(`/api/v1/projects/${allowedId}/tasks`, {
    method: "POST",
    headers: { ...auth, "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  check(created.status === 200 && replayed.status === 200, "création puis rejeu");
  const taskId = created.body.data?.taskId;
  check(typeof taskId === "string" && taskId === replayed.body.data?.taskId, "même tâche au rejeu");
  check(await prisma.task.count({ where: { id: String(taskId) } }) === 1, "une seule tâche en base");
  check(
    await prisma.activityLog.count({
      where: { entityId: String(taskId), action: "task.created", integrationId: issued.data.integrationId, actorId: null },
    }) === 1,
    "un seul journal d'intégration",
  );

  const conflict = await call(`/api/v1/projects/${allowedId}/tasks`, {
    method: "POST",
    headers: { ...auth, "content-type": "application/json" },
    body: JSON.stringify({ ...payload, title: "Contenu différent" }),
  });
  check(conflict.status === 409 && conflict.body.code === "CONFLICT", "conflit de clé");
  check(
    await prisma.activityLog.count({ where: { entityId: String(taskId), action: "task.created" } }) === 1,
    "le conflit n'ajoute pas de journal",
  );

  const note = await call(`/api/v1/projects/${allowedId}/notes`, {
    method: "POST",
    headers: { ...auth, "content-type": "application/json" },
    body: JSON.stringify({ body: "Note HTTP fictive." }),
  });
  check(note.status === 200 && note.body.ok === true, "note dans le périmètre");
  const outsideNote = await call(`/api/v1/projects/${deniedId}/notes`, {
    method: "POST",
    headers: { ...auth, "content-type": "application/json" },
    body: JSON.stringify({ body: "Note interdite." }),
  });
  check(outsideNote.status === 403, "note hors périmètre");
  check(await prisma.projectNote.count({ where: { projectId: deniedId } }) === 0, "aucune note hors périmètre");

  const today = await call("/api/v1/today", { headers: auth });
  check(today.status === 200 && today.body.data?.timezone === "Europe/Paris", "aujourd'hui");
  check(today.body.data?.civilDate === "2026-12-03", "jour civil de Paris");
  check(today.body.data?.appointments === 1, "compteur limité au périmètre");
  const todayProjects = (today.body.data?.activeProjects as { id: string }[] | undefined) ?? [];
  check(todayProjects.length === 1 && todayProjects[0]?.id === allowedId, "projets du jour limités");

  const revoked = await revokeApiToken({ admin, tokenId: issued.data.tokenId });
  check(revoked.ok, "révocation");
  const afterRevoke = await call("/api/v1/today", { headers: auth });
  check(afterRevoke.status === 401 && afterRevoke.body.message === "Jeton révoqué.", "jeton révoqué");

  process.stdout.write("HTTP pilot passed\n");
}

main()
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : "HTTP pilot failed";
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await cleanup().catch(() => undefined);
    await prisma.$disconnect();
  });
