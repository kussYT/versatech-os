import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { projectProgress } from "./constants";

describe("projectProgress", () => {
  test("utilise les tâches quand elles existent", () => {
    assert.equal(
      projectProgress(
        [
          { status: "DONE" },
          { status: "TODO" },
          { status: "CANCELED" },
        ],
        [{ status: "DONE" }, { status: "DONE" }, { status: "PENDING" }],
      ),
      50,
    );
  });

  test("bascule sur les jalons si aucune tâche active", () => {
    assert.equal(
      projectProgress(
        [{ status: "CANCELED" }],
        [
          { status: "DONE" },
          { status: "DONE" },
          { status: "DONE" },
          { status: "DONE" },
          { status: "PENDING" },
        ],
      ),
      80,
    );
  });

  test("ignore les jalons annulés", () => {
    assert.equal(
      projectProgress([], [
        { status: "DONE" },
        { status: "CANCELED" },
        { status: "PENDING" },
      ]),
      50,
    );
  });

  test("projet terminé sans tâches ni jalons → 100 %", () => {
    assert.equal(projectProgress([], [], { status: "COMPLETED" }), 100);
    assert.equal(projectProgress([], [], { status: "ARCHIVED" }), 100);
  });

  test("sinon 0 % sans inventer", () => {
    assert.equal(projectProgress([], [], { status: "ACTIVE" }), 0);
    assert.equal(projectProgress([]), 0);
  });
});
