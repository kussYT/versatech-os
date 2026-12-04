import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Prisma } from "@/generated/prisma/client";
import type { SessionUser } from "@/lib/auth/types";
import { createTask, updateTaskStatus, type TaskWriteStore } from "./write";
import {
  canTransitionTask,
  classifyTaskAnchor,
  companyScopedTaskLinks,
  personalTaskLinks,
  projectScopedTaskLinks,
} from "./write-rules";
import {
  COMPANY_NOT_FOUND_MESSAGE,
  PROJECT_NOT_FOUND_MESSAGE,
  TASK_ANCHOR_REQUIRED_MESSAGE,
  TASK_NOT_FOUND_MESSAGE,
  TASK_PROJECT_COMPANY_MISMATCH_MESSAGE,
  TASK_TRANSITION_NOT_ALLOWED_MESSAGE,
  TASK_PERSONAL_ANCHOR_MESSAGE,
  createTaskInputSchema,
} from "./schema";

const actor: SessionUser = {
  id: "user_1",
  name: "Marius",
  email: "marius@versatech.example",
  role: "ADMIN",
};

describe("task write rules", () => {
  test("company-only anchor never invents a project", () => {
    assert.deepEqual(classifyTaskAnchor(null, "co_atelier"), {
      kind: "company",
      companyId: "co_atelier",
    });
    assert.deepEqual(companyScopedTaskLinks("co_atelier"), {
      companyId: "co_atelier",
      projectId: null,
      opportunityId: null,
    });
  });

  test("project id wins and copies company from the project", () => {
    assert.deepEqual(classifyTaskAnchor("proj_site", "co_atelier"), {
      kind: "project",
      projectId: "proj_site",
      requestedCompanyId: "co_atelier",
    });
    const ok = projectScopedTaskLinks(
      { id: "proj_site", companyId: "co_atelier", opportunityId: "opp_1" },
      "co_atelier",
    );
    assert.deepEqual(ok, {
      ok: true,
      links: { companyId: "co_atelier", projectId: "proj_site", opportunityId: "opp_1" },
    });
  });

  test("mismatched companyId / project.companyId is rejected", () => {
    const result = projectScopedTaskLinks(
      { id: "proj_site", companyId: "co_atelier", opportunityId: null },
      "co_other",
    );
    assert.deepEqual(result, {
      ok: false,
      message: TASK_PROJECT_COMPANY_MISMATCH_MESSAGE,
    });
  });

  test("DONE and CANCELED are terminal", () => {
    assert.equal(canTransitionTask("TODO", "IN_PROGRESS"), true);
    assert.equal(canTransitionTask("IN_PROGRESS", "DONE"), true);
    assert.equal(canTransitionTask("DONE", "TODO"), false);
    assert.equal(canTransitionTask("CANCELED", "TODO"), false);
  });
});

function createStore(seed: {
  projects?: Record<string, { id: string; companyId: string; opportunityId: string | null }>;
  companies?: Record<string, { id: string }>;
  tasks?: Record<
    string,
    {
      id: string;
      status: "TODO" | "IN_PROGRESS" | "DONE" | "CANCELED";
      completedAt: Date | null;
      projectId: string | null;
      companyId: string | null;
    }
  >;
}) {
  const created: Array<Record<string, unknown>> = [];
  const updated: Array<Record<string, unknown>> = [];
  const logs: Array<Record<string, unknown>> = [];
  let projectLookups = 0;
  let companyLookups = 0;

  const store: TaskWriteStore = {
    project: {
      findUnique: async ({ where }) => {
        projectLookups += 1;
        return seed.projects?.[where.id] ?? null;
      },
    },
    company: {
      findUnique: async ({ where }) => {
        companyLookups += 1;
        return seed.companies?.[where.id] ?? null;
      },
    },
    task: {
      findUnique: async ({ where }) => seed.tasks?.[where.id] ?? null,
    },
    $transaction: async (fn) =>
      fn({
        task: {
          create: async ({ data }) => {
            const row = { id: "task_created", ...data };
            created.push(row);
            return { id: row.id };
          },
          createMany: async ({ data, skipDuplicates }) => {
            assert.equal(skipDuplicates, true);
            if (created.some((row) => row.id === data.id)) {
              return { count: 0 };
            }
            created.push(data);
            return { count: 1 };
          },
          update: async ({ where, data }) => {
            updated.push({ id: where.id, ...data });
            return data;
          },
        },
        activityLog: {
          findFirst: async ({ where }) => {
            const found = logs.some((log) =>
              log.actorId === where.actorId &&
              log.entityType === where.entityType &&
              log.entityId === where.entityId &&
              log.action === where.action &&
              (log.metadata as Record<string, unknown>)[where.metadata.path[0]] === where.metadata.equals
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

  return { store, created, updated, logs, lookups: { projectLookups, companyLookups: () => companyLookups, projectLookupsFn: () => projectLookups } };
}

describe("TaskService.createTask", () => {
  test("replaying a project request returns the same task and writes one audit row", async () => {
    const { store, created, logs } = createStore({
      projects: {
        proj_site: { id: "proj_site", companyId: "co_atelier", opportunityId: null },
      },
    });
    const input = {
      actor,
      title: "Préparer maquette",
      projectId: "proj_site",
      requestId: "7de6bd7f8ea1491cb0d736bd6a385b62",
    };

    const first = await createTask(input, { store });
    assert.equal(first.ok, true);
    assert.deepEqual(await createTask(input, { store }), first);
    assert.equal(created.length, 1);
    assert.equal(logs.length, 1);
    assert.equal(logs[0].action, "task.created");

    const conflict = await createTask({ ...input, title: "Autre tâche" }, { store });
    assert.equal(conflict.ok, false);
    if (!conflict.ok) assert.equal(conflict.code, "CONFLICT");
    assert.equal(created.length, 1);
    assert.equal(logs.length, 1);

    const other = await createTask({
      ...input,
      requestId: "c2fd3dacc3c34ea98986a1de6b48f798",
    }, { store });
    assert.equal(other.ok, true);
    assert.notDeepEqual(other, first);
    assert.equal(created.length, 2);
    assert.equal(logs.length, 2);
  });

  test("project-scoped task copies companyId and opportunityId from the project", async () => {
    const { store, created, logs, lookups } = createStore({
      projects: {
        proj_site: { id: "proj_site", companyId: "co_atelier", opportunityId: "opp_1" },
      },
    });

    const result = await createTask(
      {
        actor,
        title: "Préparer maquette",
        projectId: "proj_site",
        priority: "HIGH",
      },
      { store },
    );

    assert.equal(result.ok, true);
    if (!result.ok) {
      return;
    }
    assert.deepEqual(result.data, {
      taskId: "task_created",
      projectId: "proj_site",
      companyId: "co_atelier",
    });
    assert.equal(created[0]?.companyId, "co_atelier");
    assert.equal(created[0]?.projectId, "proj_site");
    assert.equal(created[0]?.opportunityId, "opp_1");
    assert.equal(created[0]?.status, "TODO");
    assert.equal(created[0]?.assignedToId, actor.id);
    assert.equal(created[0]?.priority, "HIGH");
    assert.deepEqual(logs[0]?.metadata, { projectId: "proj_site", companyId: "co_atelier" });
    assert.equal(lookups.projectLookupsFn(), 1);
  });

  test("company-level task persists companyId without inventing a project", async () => {
    const { store, created, logs, lookups } = createStore({
      companies: { co_atelier: { id: "co_atelier" } },
      projects: {
        proj_principal: { id: "proj_principal", companyId: "co_atelier", opportunityId: "opp_hidden" },
      },
    });

    const result = await createTask(
      { actor, title: "Rappeler Jacques", companyId: "co_atelier" },
      { store },
    );

    assert.equal(result.ok, true);
    if (!result.ok) {
      return;
    }
    assert.equal(result.data.taskId, "task_created");
    assert.equal(result.data.companyId, "co_atelier");
    assert.equal("projectId" in result.data, false);
    assert.equal(created[0]?.companyId, "co_atelier");
    assert.equal(created[0]?.projectId, null);
    assert.equal(created[0]?.opportunityId, null);
    assert.deepEqual(logs[0]?.metadata, { companyId: "co_atelier" });
    assert.equal(JSON.stringify(created[0]).includes("proj_principal"), false);
    assert.equal(lookups.projectLookupsFn(), 0);
    assert.equal(lookups.companyLookups(), 1);
  });

  test("both ids keep project rules when the project belongs to the company", async () => {
    const { store, created } = createStore({
      projects: {
        proj_site: { id: "proj_site", companyId: "co_atelier", opportunityId: "opp_1" },
      },
      companies: { co_atelier: { id: "co_atelier" } },
    });
    const result = await createTask(
      { actor, title: "Livrable", projectId: "proj_site", companyId: "co_atelier" },
      { store },
    );
    assert.equal(result.ok, true);
    assert.equal(created[0]?.projectId, "proj_site");
    assert.equal(created[0]?.companyId, "co_atelier");
    assert.equal(created[0]?.opportunityId, "opp_1");
  });

  test("both ids reject a project that belongs to another company", async () => {
    const { store, created } = createStore({
      projects: {
        proj_site: { id: "proj_site", companyId: "co_atelier", opportunityId: null },
      },
    });
    const result = await createTask(
      { actor, title: "Livrable", projectId: "proj_site", companyId: "co_other" },
      { store },
    );
    assert.equal(result.ok, false);
    if (result.ok) {
      return;
    }
    assert.equal(result.code, "CONFLICT");
    assert.equal(result.message, TASK_PROJECT_COMPANY_MISMATCH_MESSAGE);
    assert.equal(created.length, 0);
  });

  test("neither company nor project is VALIDATION", async () => {
    const parsed = createTaskInputSchema.safeParse({ title: "Sans ancre" });
    assert.equal(parsed.success, false);
    const result = await createTask({ actor, title: "Sans ancre" }, { store: createStore({}).store });
    assert.equal(result.ok, false);
    if (result.ok) {
      return;
    }
    assert.equal(result.code, "VALIDATION");
    assert.equal(result.message, "Vérifiez les champs du formulaire.");
    assert.ok(result.fieldErrors?.companyId?.includes(TASK_ANCHOR_REQUIRED_MESSAGE));
  });

  test("unknown project / company are NOT_FOUND", async () => {
    const missingProject = await createTask(
      { actor, title: "X", projectId: "proj_missing" },
      { store: createStore({}).store },
    );
    assert.equal(missingProject.ok, false);
    if (!missingProject.ok) {
      assert.equal(missingProject.code, "NOT_FOUND");
      assert.equal(missingProject.message, PROJECT_NOT_FOUND_MESSAGE);
    }

    const missingCompany = await createTask(
      { actor, title: "X", companyId: "co_missing" },
      { store: createStore({}).store },
    );
    assert.equal(missingCompany.ok, false);
    if (!missingCompany.ok) {
      assert.equal(missingCompany.code, "NOT_FOUND");
      assert.equal(missingCompany.message, COMPANY_NOT_FOUND_MESSAGE);
    }
  });

  test("defaults priority to NORMAL and optional source=ai", async () => {
    const { store, created, logs } = createStore({
      companies: { co_atelier: { id: "co_atelier" } },
    });
    const result = await createTask(
      { actor, title: "Note", companyId: "co_atelier", source: "ai" },
      { store },
    );
    assert.equal(result.ok, true);
    assert.equal(created[0]?.priority, "NORMAL");
    assert.deepEqual(logs[0]?.metadata, { companyId: "co_atelier", source: "ai" });
    assert.equal(JSON.stringify(logs[0]).includes("prompt"), false);
  });
});

describe("TaskService.updateTaskStatus", () => {
  test("IN_PROGRESS → DONE sets completedAt and journals the transition", async () => {
    const now = new Date("2026-09-19T15:00:00.000Z");
    const { store, updated, logs } = createStore({
      tasks: {
        task_1: {
          id: "task_1",
          status: "IN_PROGRESS",
          completedAt: null,
          projectId: "proj_site",
          companyId: "co_atelier",
        },
      },
    });
    const result = await updateTaskStatus(
      { actor, taskId: "task_1", status: "DONE" },
      { store, now },
    );
    assert.equal(result.ok, true);
    assert.deepEqual(updated[0], { id: "task_1", status: "DONE", completedAt: now });
    assert.equal(logs[0]?.action, "task.status_changed");
    assert.deepEqual(logs[0]?.metadata, {
      projectId: "proj_site",
      fromStatus: "IN_PROGRESS",
      toStatus: "DONE",
    });
  });

  test("same status is a no-op", async () => {
    const { store, updated, logs } = createStore({
      tasks: {
        task_1: {
          id: "task_1",
          status: "TODO",
          completedAt: null,
          projectId: null,
          companyId: "co_atelier",
        },
      },
    });
    const result = await updateTaskStatus({ actor, taskId: "task_1", status: "TODO" }, { store });
    assert.equal(result.ok, true);
    if (!result.ok) {
      return;
    }
    assert.equal(result.data.companyId, "co_atelier");
    assert.equal("projectId" in result.data, false);
    assert.equal(updated.length, 0);
    assert.equal(logs.length, 0);
  });

  test("illegal transition is CONFLICT", async () => {
    const { store, updated } = createStore({
      tasks: {
        task_1: {
          id: "task_1",
          status: "DONE",
          completedAt: new Date(),
          projectId: "proj_site",
          companyId: "co_atelier",
        },
      },
    });
    const result = await updateTaskStatus({ actor, taskId: "task_1", status: "TODO" }, { store });
    assert.equal(result.ok, false);
    if (result.ok) {
      return;
    }
    assert.equal(result.code, "CONFLICT");
    assert.equal(result.message, TASK_TRANSITION_NOT_ALLOWED_MESSAGE);
    assert.equal(updated.length, 0);
  });

  test("unknown task is NOT_FOUND", async () => {
    const result = await updateTaskStatus(
      { actor, taskId: "task_missing", status: "DONE" },
      { store: createStore({}).store },
    );
    assert.equal(result.ok, false);
    if (result.ok) {
      return;
    }
    assert.equal(result.code, "NOT_FOUND");
    assert.equal(result.message, TASK_NOT_FOUND_MESSAGE);
  });
});

describe("personal tasks", () => {
  test("personal anchor needs the explicit flag and never invents a project", () => {
    assert.deepEqual(classifyTaskAnchor(null, null, true), { kind: "personal" });
    assert.deepEqual(classifyTaskAnchor("", "  ", true), { kind: "personal" });
    assert.deepEqual(classifyTaskAnchor(null, null), { kind: "none" });
    assert.deepEqual(classifyTaskAnchor("proj_site", null, true), {
      kind: "project",
      projectId: "proj_site",
    });
    assert.deepEqual(personalTaskLinks(), {
      companyId: null,
      projectId: null,
      opportunityId: null,
    });
  });

  test("schema accepts personal without anchor and rejects personal with an anchor", () => {
    assert.equal(createTaskInputSchema.safeParse({ title: "Perso", personal: true }).success, true);
    assert.equal(
      createTaskInputSchema.safeParse({
        title: "Perso",
        personal: true,
        requestId: "a".repeat(32),
      }).success,
      true,
    );
    const withProject = createTaskInputSchema.safeParse({
      title: "Perso",
      personal: true,
      projectId: "proj_site",
    });
    assert.equal(withProject.success, false);
    assert.equal(createTaskInputSchema.safeParse({ title: "Perso" }).success, false);
    if (!withProject.success) {
      assert.equal(withProject.error.issues[0]?.message, TASK_PERSONAL_ANCHOR_MESSAGE);
    }
  });

  test("createTask personal: assigned to the actor, no project/company, journaled", async () => {
    const { store, created, logs, lookups } = createStore({});
    const result = await createTask(
      { actor, title: "  Appeler le comptable  ", priority: "URGENT", personal: true },
      { store },
    );
    assert.equal(result.ok, true);
    if (!result.ok) {
      return;
    }
    assert.equal("projectId" in result.data, false);
    assert.equal("companyId" in result.data, false);
    assert.equal(created.length, 1);
    assert.equal(created[0]?.title, "Appeler le comptable");
    assert.equal(created[0]?.projectId, null);
    assert.equal(created[0]?.companyId, null);
    assert.equal(created[0]?.opportunityId, null);
    assert.equal(created[0]?.assignedToId, actor.id);
    assert.equal(created[0]?.priority, "URGENT");
    assert.equal(logs[0]?.action, "task.created");
    assert.equal(logs[0]?.actorId, actor.id);
    assert.deepEqual(logs[0]?.metadata, {});
    assert.equal(lookups.projectLookupsFn(), 0);
    assert.equal(lookups.companyLookups(), 0);
  });

  test("createTask personal requires an authenticated actor and refuses integrations", async () => {
    const { store, created } = createStore({});
    const anonymous = await createTask({ actor: null, title: "Perso", personal: true }, { store });
    assert.equal(anonymous.ok, false);
    if (!anonymous.ok) {
      assert.equal(anonymous.code, "AUTH_REQUIRED");
    }
    const integration = await createTask(
      { actor: null, integrationId: "int_1", title: "Perso", personal: true },
      { store },
    );
    assert.equal(integration.ok, false);
    if (!integration.ok) {
      assert.equal(integration.code, "VALIDATION");
    }
    assert.equal(created.length, 0);
  });

  test("createTask personal with a project is VALIDATION", async () => {
    const { store, created } = createStore({});
    const result = await createTask(
      { actor, title: "Perso", personal: true, projectId: "proj_site" },
      { store },
    );
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.code, "VALIDATION");
    }
    assert.equal(created.length, 0);
  });
});

describe("optional shared tx", () => {
  test("createTask uses the passed tx and does not open a nested $transaction", async () => {
    const created: Array<Record<string, unknown>> = [];
    const logs: Array<Record<string, unknown>> = [];
    let nested = 0;
    const { store } = createStore({
      companies: { co_atelier: { id: "co_atelier" } },
    });
    store.$transaction = async (fn) => {
      nested += 1;
      return fn({
        task: {
          create: async ({ data }) => {
            created.push({ id: "nested", ...data });
            return { id: "nested" };
          },
          createMany: async () => assert.fail("unexpected nested transaction"),
          update: async () => ({}),
        },
        activityLog: {
          findFirst: async () => assert.fail("unexpected nested transaction"),
          create: async ({ data }) => {
            logs.push(data);
            return data;
          },
        },
      });
    };

    const tx = {
      project: store.project,
      company: store.company,
      task: {
        findUnique: store.task.findUnique,
        create: async ({ data }: { data: Record<string, unknown> }) => {
          created.push({ id: "task_shared", ...data });
          return { id: "task_shared" };
        },
        update: async () => ({}),
      },
      activityLog: {
        create: async ({ data }: { data: Record<string, unknown> }) => {
          logs.push(data);
          return data;
        },
      },
    } as unknown as Prisma.TransactionClient;

    const result = await createTask({ actor, title: "Note", companyId: "co_atelier" }, { tx });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.data.taskId, "task_shared");
    }
    assert.equal(nested, 0);
    assert.equal(created[0]?.id, "task_shared");
    assert.equal(logs[0]?.action, "task.created");
  });
});
