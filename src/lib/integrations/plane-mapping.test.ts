import assert from "node:assert/strict";
import test from "node:test";

import {
  buildPlaneWorkItemUrl,
  isPlaneWorkItemActive,
  mapPlanePriority,
  mapPlaneProject,
  mapPlaneState,
  mapPlaneStatus,
  mapPlaneWorkItem,
  type PlaneState,
} from "./plane-mapping";

const APP = "https://app.plane.so";

test("mapPlaneStatus normalise les six états Versatech", () => {
  assert.equal(mapPlaneStatus("Intake"), "Intake");
  assert.equal(mapPlaneStatus("ready for agent"), "Ready for Agent");
  assert.equal(mapPlaneStatus("  In   Progress "), "In Progress");
  assert.equal(mapPlaneStatus("In Review"), "In Review");
  assert.equal(mapPlaneStatus("Done"), "Done");
  assert.equal(mapPlaneStatus("Cancelled"), "Cancelled");
  assert.equal(mapPlaneStatus("Canceled"), "Cancelled");
});

test("mapPlaneStatus retombe sur le groupe terminal, sinon null", () => {
  assert.equal(mapPlaneStatus("Shipped", "completed"), "Done");
  assert.equal(mapPlaneStatus("Dropped", "cancelled"), "Cancelled");
  assert.equal(mapPlaneStatus("Mystery", "started"), null);
  assert.equal(mapPlaneStatus(null), null);
});

test("mapPlanePriority rejette les valeurs inconnues", () => {
  assert.equal(mapPlanePriority("urgent"), "urgent");
  assert.equal(mapPlanePriority("high"), "high");
  assert.equal(mapPlanePriority(null), "none");
  assert.equal(mapPlanePriority("critical"), "none");
});

test("buildPlaneWorkItemUrl pointe vers app.plane.so/<workspace>/browse/<clé>/", () => {
  assert.equal(
    buildPlaneWorkItemUrl(`${APP}/`, "versatech", "VTOS-7"),
    "https://app.plane.so/versatech/browse/VTOS-7/",
  );
});

test("mapPlaneProject exige id, nom et identifiant", () => {
  const options = { appBaseUrl: APP, workspaceSlug: "versatech" };
  assert.deepEqual(
    mapPlaneProject({ id: "p1", name: "Versatech OS", identifier: "VTOS" }, options),
    {
      id: "p1",
      name: "Versatech OS",
      identifier: "VTOS",
      url: "https://app.plane.so/versatech/projects/p1/",
    },
  );
  assert.equal(mapPlaneProject({ id: "p1", name: "x" }, options), null);
});

test("mapPlaneState conserve le groupe et le statut normalisé", () => {
  assert.deepEqual(
    mapPlaneState({ id: "s1", name: "In Review", group: "started" }),
    { id: "s1", name: "In Review", group: "started", status: "In Review" },
  );
  assert.equal(mapPlaneState({ name: "sans id" }), null);
});

const states = new Map<string, PlaneState>([
  [
    "s-progress",
    { id: "s-progress", name: "In Progress", group: "started", status: "In Progress" },
  ],
  ["s-done", { id: "s-done", name: "Done", group: "completed", status: "Done" }],
]);

const baseOptions = {
  project: { id: "p1", identifier: "VTOS" },
  states,
  appBaseUrl: APP,
  workspaceSlug: "versatech",
};

test("mapPlaneWorkItem résout l'état par id et construit VTOS-n + URL", () => {
  const item = mapPlaneWorkItem(
    {
      id: "w1",
      sequence_id: 7,
      name: "Connecteur Plane",
      priority: "high",
      state: "s-progress",
      created_at: "2026-12-04T10:00:00Z",
    },
    baseOptions,
  );

  assert.ok(item);
  assert.equal(item.key, "VTOS-7");
  assert.equal(item.status, "In Progress");
  assert.equal(item.priority, "high");
  assert.equal(item.url, "https://app.plane.so/versatech/browse/VTOS-7/");
  assert.equal(item.updatedAt, null);
  assert.equal(isPlaneWorkItemActive(item), true);
});

test("mapPlaneWorkItem accepte un état embarqué (expand=state)", () => {
  const item = mapPlaneWorkItem(
    {
      id: "w2",
      sequence_id: 3,
      name: "Docs",
      state: { id: "x", name: "Cancelled", group: "cancelled" },
    },
    baseOptions,
  );

  assert.ok(item);
  assert.equal(item.status, "Cancelled");
  assert.equal(item.priority, "none");
  assert.equal(isPlaneWorkItemActive(item), false);
});

test("mapPlaneWorkItem ignore les entrées incomplètes", () => {
  assert.equal(mapPlaneWorkItem({ id: "w3", name: "sans sequence" }, baseOptions), null);
});

test("isPlaneWorkItemActive traite un état inconnu selon son groupe", () => {
  assert.equal(isPlaneWorkItemActive({ status: null, stateGroup: "started" }), true);
  assert.equal(isPlaneWorkItemActive({ status: null, stateGroup: null }), true);
  assert.equal(isPlaneWorkItemActive({ status: null, stateGroup: "completed" }), false);
  assert.equal(isPlaneWorkItemActive({ status: "Done", stateGroup: "started" }), false);
});
