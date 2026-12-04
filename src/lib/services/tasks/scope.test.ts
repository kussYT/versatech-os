import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createTaskSchema } from "@/lib/validations/task";
import { isPersonalTask, parseTaskScope, taskScopeWhere } from "./scope";

describe("task scope", () => {
  test("parseTaskScope falls back to all", () => {
    assert.equal(parseTaskScope(undefined), "all");
    assert.equal(parseTaskScope("n'importe quoi"), "all");
    assert.equal(parseTaskScope("personal"), "personal");
    assert.equal(parseTaskScope(["project", "personal"]), "project");
  });

  test("personal scope is limited to the actor's tasks without project nor company", () => {
    assert.deepEqual(taskScopeWhere("personal", "user_1"), {
      projectId: null,
      companyId: null,
      assignedToId: "user_1",
    });
  });

  test("project scope excludes personal tasks", () => {
    assert.deepEqual(taskScopeWhere("project", "user_1"), {
      OR: [{ projectId: { not: null } }, { companyId: { not: null } }],
    });
  });

  test("all scope never leaks another user's personal tasks", () => {
    assert.deepEqual(taskScopeWhere("all", "user_1"), {
      OR: [
        { projectId: { not: null } },
        { companyId: { not: null } },
        { projectId: null, companyId: null, assignedToId: "user_1" },
      ],
    });
  });

  test("isPersonalTask", () => {
    assert.equal(isPersonalTask({ project: null, company: null }), true);
    assert.equal(isPersonalTask({ project: null, company: { id: "c" } }), false);
    assert.equal(isPersonalTask({ project: { id: "p" }, company: null }), false);
  });
});

describe("createTaskSchema (formulaire)", () => {
  const base = {
    title: "Facture",
    priority: "NORMAL",
    dueAt: "",
    description: "",
  };

  test("projectId vide : tâche perso", () => {
    const parsed = createTaskSchema.safeParse({ ...base, projectId: "" });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.projectId, null);
    }
  });

  test("projectId renseigné est conservé", () => {
    const parsed = createTaskSchema.safeParse({ ...base, projectId: " proj_1 " });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.projectId, "proj_1");
    }
  });

  test("le titre reste obligatoire", () => {
    assert.equal(createTaskSchema.safeParse({ ...base, title: "  ", projectId: "" }).success, false);
  });
});
