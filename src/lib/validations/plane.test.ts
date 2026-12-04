import assert from "node:assert/strict";
import test from "node:test";

import { linkPlaneProjectSchema, unlinkPlaneProjectSchema } from "./plane";

test("liaison Plane : projet et projet Plane requis", () => {
  assert.equal(
    linkPlaneProjectSchema.safeParse({ projectId: "p1", planeProjectId: " abc " }).data
      ?.planeProjectId,
    "abc",
  );
  assert.equal(
    linkPlaneProjectSchema.safeParse({ projectId: "p1", planeProjectId: "  " }).success,
    false,
  );
  assert.equal(
    linkPlaneProjectSchema.safeParse({ projectId: "", planeProjectId: "abc" }).success,
    false,
  );
});

test("retrait du lien Plane : projet requis", () => {
  assert.equal(unlinkPlaneProjectSchema.safeParse({ projectId: "p1" }).success, true);
  assert.equal(unlinkPlaneProjectSchema.safeParse({ projectId: "" }).success, false);
});
