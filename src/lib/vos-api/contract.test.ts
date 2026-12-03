import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { SessionUser } from "@/lib/auth/types";
import { serviceOk } from "@/lib/services/_shared/result";
import { createTask, type TaskWriteStore } from "@/lib/services/tasks/write";
import type { ApiGrant, ProjectRef } from "./access";
import { addProjectNoteForApi } from "./notes";
import { searchProjectsForApi } from "./search";
import { createTaskForApi } from "./tasks";
import { readTodayForApi } from "./today";
import { toVosToday } from "./today-view";

const actor: SessionUser = {
  id: "user_vos_api",
  name: "Camille Fictive",
  email: "camille.fictive@example.test",
  role: "ADMIN",
};

const guest = { ...actor, role: "GUEST" as SessionUser["role"] };

const vitrine: ProjectRef = {
  id: "proj_vitrine",
  name: "Vitrine Unica",
  company: { id: "co_unica", name: "Unica Fictif" },
};
const maintenance: ProjectRef = {
  id: "proj_maintenance",
  name: "Maintenance Unica",
  company: { id: "co_unica", name: "Unica Fictif" },
};

const requestKey = "7de6bd7f8ea1491cb0d736bd6a385b62";

function projectsOf(actorProjects: ProjectRef[]) {
  let reads = 0;
  return {
    reads: () => reads,
    deps: {
      store: {
        project: {
          findMany: async () => {
            reads += 1;
            return actorProjects.map((project) => ({
              id: project.id,
              name: project.name,
              company: project.company,
            }));
          },
        },
      },
    },
  };
}

function loadProject(id: string) {
  return [vitrine, maintenance].find((project) => project.id === id) ?? null;
}

function memoryTaskStore() {
  const created: Array<Record<string, unknown>> = [];
  const logs: Array<{
    actorId: string | null;
    integrationId?: string | null;
    entityType: string;
    entityId: string;
    action: string;
    metadata: Record<string, string | number | boolean | null>;
  }> = [];
  const store: TaskWriteStore = {
    project: {
      findUnique: async ({ where }) =>
        where.id === vitrine.id
          ? { id: vitrine.id, companyId: vitrine.company.id, opportunityId: null }
          : null,
    },
    company: { findUnique: async () => null },
    task: { findUnique: async () => null },
    $transaction: async (fn) =>
      fn({
        task: {
          create: async ({ data }) => {
            created.push({ id: "task_created", ...data });
            return { id: "task_created" };
          },
          createMany: async ({ data, skipDuplicates }) => {
            assert.equal(skipDuplicates, true);
            if (created.some((row) => row.id === data.id)) {
              return { count: 0 };
            }
            created.push({ ...data });
            return { count: 1 };
          },
          update: async () => ({}),
        },
        activityLog: {
          findFirst: async ({ where }) => {
            const found = logs.some(
              (log) =>
                log.actorId === where.actorId &&
                log.entityType === where.entityType &&
                log.entityId === where.entityId &&
                log.action === where.action &&
                log.metadata[where.metadata.path[0]] === where.metadata.equals,
            );
            return found ? { id: "log_created" } : null;
          },
          create: async ({ data }) => {
            logs.push(data);
            return data;
          },
        },
      }),
  };
  return { store, created, logs };
}

describe("contrat VOS API — identité et droits", () => {
  test("refuse la recherche, la tâche, la note et Aujourd'hui sans identité", async () => {
    const search = projectsOf([vitrine]);
    const found = await searchProjectsForApi({ actor: null, query: "Unica" }, search.deps);
    assert.equal(found.status, 401);
    assert.equal(found.body.ok, false);
    if (!found.body.ok) assert.equal(found.body.code, "AUTH_REQUIRED");
    assert.equal(search.reads(), 0);

    const task = await createTaskForApi({
      actor: null,
      projectId: vitrine.id,
      body: { title: "Préparer", requestId: requestKey },
    });
    assert.equal(task.status, 401);

    const note = await addProjectNoteForApi({
      actor: null,
      projectId: vitrine.id,
      body: { body: "Note fictive" },
    });
    assert.equal(note.status, 401);

    const today = toVosToday(
      { generatedAt: "2026-12-03T10:00:00.000Z", appointments: 0, activeProjects: [] },
      new Date("2026-12-03T10:00:00.000Z"),
    );
    assert.equal(today.empty, true);
    const denied = await import("./today");
    const overview = await denied.readTodayForApi({ actor: null });
    assert.equal(overview.status, 401);
  });

  test("refuse un acteur authentifié dont le rôle n'est pas opérateur", async () => {
    const search = projectsOf([vitrine, maintenance]);
    const found = await searchProjectsForApi({ actor: guest, query: "Unica" }, search.deps);
    assert.equal(found.status, 403);
    if (!found.body.ok) assert.equal(found.body.code, "FORBIDDEN");
    assert.equal(search.reads(), 0);

    let created = 0;
    const task = await createTaskForApi(
      { actor: guest, projectId: vitrine.id, body: { title: "Préparer", requestId: requestKey } },
      { loadProject: async (id) => loadProject(id), createTask: async () => { created += 1; return serviceOk({ taskId: "x" }); } },
    );
    assert.equal(task.status, 403);
    assert.equal(created, 0);

    let noted = 0;
    const note = await addProjectNoteForApi(
      { actor: guest, projectId: maintenance.id, body: { body: "Note fictive" } },
      {
        loadProject: async (id) => loadProject(id),
        createNote: async () => {
          noted += 1;
          return serviceOk({ projectId: maintenance.id, noteId: "note" });
        },
      },
    );
    assert.equal(note.status, 403);
    assert.equal(noted, 0);
  });
});

describe("contrat VOS API — recherche de projet", () => {
  test("une recherche ambiguë renvoie les candidats sans en choisir un", async () => {
    const search = projectsOf([maintenance, vitrine]);
    const result = await searchProjectsForApi(
      { actor, query: "  unica   fictif " },
      search.deps,
    );

    assert.equal(result.status, 200);
    assert.equal(result.body.ok, true);
    if (!result.body.ok) return;
    assert.equal(result.body.data.status, "ambiguous");
    assert.equal(result.body.data.selectionRequired, true);
    assert.equal(result.body.data.query, "unica fictif");
    assert.deepEqual(result.body.data.projects, [maintenance, vitrine]);
    for (const project of result.body.data.projects) {
      assert.deepEqual(Object.keys(project).sort(), ["company", "id", "name"]);
      assert.deepEqual(Object.keys(project.company).sort(), ["id", "name"]);
    }
  });

  test("un jeton ne renvoie que les projets autorisés et refuse le reste", async () => {
    const search = projectsOf([maintenance, vitrine]);
    const grant: ApiGrant = {
      integrationId: "int_codex",
      tokenId: "tok_codex",
      operations: ["projects.search"],
      projectIds: [vitrine.id],
    };
    const result = await searchProjectsForApi({ actor: null, grant, query: "Unica" }, search.deps);
    assert.equal(result.status, 200);
    assert.equal(result.body.ok, true);
    if (result.body.ok) {
      assert.equal(result.body.data.status, "unique");
      assert.equal(result.body.data.selectionRequired, false);
      assert.deepEqual(result.body.data.projects, [vitrine]);
    }

    const closed = await searchProjectsForApi(
      { actor: null, grant: { ...grant, operations: ["today.read"] }, query: "Unica" },
      search.deps,
    );
    assert.equal(closed.status, 403);
    assert.equal(search.reads(), 1);

    const overview = await readTodayForApi({ actor: null, grant });
    assert.equal(overview.status, 403);

    let created = 0;
    const task = await createTaskForApi(
      {
        actor: null,
        grant,
        projectId: maintenance.id,
        body: { title: "Hors périmètre", requestId: requestKey },
      },
      {
        loadProject: async (id) => loadProject(id),
        createTask: async () => {
          created += 1;
          return serviceOk({ taskId: "x" });
        },
      },
    );
    assert.equal(task.status, 403);
    assert.equal(created, 0);
  });

  test("une recherche trop courte est refusée avant toute lecture", async () => {
    const search = projectsOf([vitrine]);
    const result = await searchProjectsForApi({ actor, query: " a " }, search.deps);
    assert.equal(result.status, 400);
    if (!result.body.ok) assert.equal(result.body.code, "VALIDATION");
    assert.equal(search.reads(), 0);
  });
});

describe("contrat VOS API — tâche idempotente", () => {
  test("même clé et même contenu renvoie la même tâche, un contenu différent entre en conflit", async () => {
    const { store, created, logs } = memoryTaskStore();
    const body = {
      title: "Préparer le point fictif",
      requestId: requestKey,
      priority: "URGENT" as const,
      dueAt: "2026-12-02T22:59:59.999Z",
      description: "Préparation fictive",
    };
    const deps = {
      loadProject: async (id: string) => loadProject(id),
      createTask: (input: Parameters<typeof createTask>[0]) => createTask(input, { store }),
    };

    const first = await createTaskForApi({ actor, projectId: vitrine.id, body }, deps);
    const replay = await createTaskForApi({ actor, projectId: vitrine.id, body }, deps);
    assert.equal(first.status, 200);
    assert.deepEqual(replay, first);
    assert.equal(created.length, 1);
    assert.equal(logs.length, 1);
    assert.equal(logs[0]?.action, "task.created");
    assert.equal(created[0]?.title, body.title);
    assert.equal(created[0]?.projectId, vitrine.id);
    assert.equal(created[0]?.companyId, vitrine.company.id);
    assert.equal(created[0]?.priority, "URGENT");
    assert.equal((created[0]?.dueAt as Date).toISOString(), body.dueAt);

    const conflict = await createTaskForApi(
      { actor, projectId: vitrine.id, body: { ...body, title: "Autre tâche fictive" } },
      deps,
    );
    assert.equal(conflict.status, 409);
    if (!conflict.body.ok) assert.equal(conflict.body.code, "CONFLICT");
    assert.equal(created.length, 1);
    assert.equal(logs.length, 1);
  });

  test("refuse un projet absent et une clé invalide sans écrire", async () => {
    let writes = 0;
    const missing = await createTaskForApi(
      { actor, projectId: "proj_absent", body: { title: "Préparer", requestId: requestKey } },
      {
        loadProject: async () => null,
        createTask: async () => {
          writes += 1;
          return serviceOk({ taskId: "should-not" });
        },
      },
    );
    assert.equal(missing.status, 404);
    assert.equal(writes, 0);

    const invalid = await createTaskForApi(
      { actor, projectId: vitrine.id, body: { title: "Préparer", requestId: "pas-une-cle", projectId: "autre" } },
      { loadProject: async (id) => loadProject(id) },
    );
    assert.equal(invalid.status, 400);
    if (!invalid.body.ok) assert.equal(invalid.body.code, "VALIDATION");
  });
});

describe("contrat VOS API — note rattachée au projet", () => {
  test("la note est écrite sur le projet demandé, pas sur l'autre projet du même client", async () => {
    const written: Array<{ projectId: string; body: string }> = [];
    const result = await addProjectNoteForApi(
      { actor, projectId: maintenance.id, body: { body: "  Compte rendu fictif  " } },
      {
        loadProject: async (id) => loadProject(id),
        createNote: async (_actor, input) => {
          written.push(input);
          return serviceOk({ projectId: input.projectId, noteId: "note_maintenance" });
        },
      },
    );

    assert.equal(result.status, 200);
    if (result.body.ok) {
      assert.equal(result.body.data.projectId, maintenance.id);
      assert.equal(result.body.data.noteId, "note_maintenance");
    }
    assert.deepEqual(written, [{ projectId: maintenance.id, body: "Compte rendu fictif" }]);
    assert.equal(written.some((note) => note.projectId === vitrine.id), false);
  });
});

describe("contrat VOS API — Aujourd'hui", () => {
  test("journée vide, prochaine action, et bascule de minuit à Paris", () => {
    const before = new Date("2026-12-02T22:59:59.999Z");
    const midnight = new Date("2026-12-02T23:00:00.000Z");
    const empty = toVosToday(
      { generatedAt: before.toISOString(), appointments: 0, activeProjects: [] },
      before,
    );
    assert.equal(empty.empty, true);
    assert.equal(empty.appointments, 0);
    assert.deepEqual(empty.activeProjects, []);
    assert.equal(empty.civilDate, "2026-12-02");
    assert.equal(empty.timezone, "Europe/Paris");

    const opened = toVosToday(
      {
        generatedAt: midnight.toISOString(),
        appointments: 1,
        activeProjects: [
          {
            ...vitrine,
            status: "ACTIVE",
            nextAction: {
              id: "task_retard",
              title: "Préparer le point fictif",
              dueAt: before.toISOString(),
              priority: "URGENT",
              timing: "overdue",
            },
          },
          { ...maintenance, status: "ACTIVE", nextAction: null },
        ],
      },
      midnight,
    );
    assert.equal(opened.civilDate, "2026-12-03");
    assert.equal(opened.empty, false);
    assert.equal(opened.appointments, 1);
    assert.equal(opened.activeProjects[0]?.nextAction?.timing, "overdue");
    assert.equal(opened.activeProjects[1]?.nextAction, null);
  });
});
