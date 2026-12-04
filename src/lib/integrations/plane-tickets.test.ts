import assert from "node:assert/strict";
import test from "node:test";

import type { PlaneWorkItem } from "./plane-mapping";
import {
  buildPlaneTicketViews,
  findPullRequestForTicket,
  isPlaneBoardStatus,
  pullRequestMentionsTicket,
  type PlanePullRequestLink,
} from "./plane-tickets";

function item(overrides: Partial<PlaneWorkItem>): PlaneWorkItem {
  return {
    id: "id",
    projectId: "proj-1",
    key: "VTOS-1",
    sequenceId: 1,
    title: "Ticket",
    priority: "none",
    stateId: null,
    stateName: null,
    stateGroup: null,
    status: "In Progress",
    url: "https://app.plane.so/versatech/browse/VTOS-1/",
    createdAt: null,
    updatedAt: null,
    ...overrides,
  };
}

function pull(overrides: Partial<PlanePullRequestLink>): PlanePullRequestLink {
  return {
    number: 1,
    title: "feat",
    url: "https://github.com/o/r/pull/1",
    branch: "cursor/feat-1111",
    draft: false,
    ...overrides,
  };
}

test("seuls Ready for Agent, In Progress et In Review sont conservés", () => {
  assert.equal(isPlaneBoardStatus("Ready for Agent"), true);
  assert.equal(isPlaneBoardStatus("In Progress"), true);
  assert.equal(isPlaneBoardStatus("In Review"), true);
  assert.equal(isPlaneBoardStatus("Intake"), false);
  assert.equal(isPlaneBoardStatus("Done"), false);
  assert.equal(isPlaneBoardStatus(null), false);

  const views = buildPlaneTicketViews([
    item({ key: "VTOS-1", status: "Intake" }),
    item({ key: "VTOS-2", status: "Done" }),
    item({ key: "VTOS-3", status: null }),
    item({ key: "VTOS-4", status: "In Review" }),
  ]);
  assert.deepEqual(
    views.map((view) => view.key),
    ["VTOS-4"],
  );
});

test("tri : In Review, In Progress, Ready for Agent puis priorité", () => {
  const views = buildPlaneTicketViews([
    item({ key: "VTOS-10", status: "Ready for Agent", priority: "urgent" }),
    item({ key: "VTOS-11", status: "In Progress", priority: "low" }),
    item({ key: "VTOS-12", status: "In Progress", priority: "high" }),
    item({ key: "VTOS-13", status: "In Review", priority: "none" }),
  ]);
  assert.deepEqual(
    views.map((view) => view.key),
    ["VTOS-13", "VTOS-12", "VTOS-11", "VTOS-10"],
  );
});

test("la clé VTOS-1 ne correspond pas à VTOS-12", () => {
  assert.equal(
    pullRequestMentionsTicket({ title: "feat: VTOS-12 vue Plane", branch: "x" }, "VTOS-1"),
    false,
  );
  assert.equal(
    pullRequestMentionsTicket({ title: "feat: VTOS-12 vue Plane", branch: "x" }, "VTOS-12"),
    true,
  );
  assert.equal(
    pullRequestMentionsTicket({ title: "feat", branch: "cursor/vtos-12-plane-49ad" }, "VTOS-12"),
    true,
  );
  assert.equal(
    pullRequestMentionsTicket({ title: "feat", branch: "cursor/vtos-120-plane" }, "VTOS-12"),
    false,
  );
});

test("la PR est reliée par titre ou branche, sinon null", () => {
  const pulls = [
    pull({ number: 5, title: "chore: deps", branch: "cursor/deps-1" }),
    pull({ number: 7, title: "feat(plane): VTOS-12", branch: "cursor/x" }),
  ];
  assert.equal(findPullRequestForTicket("VTOS-12", pulls)?.number, 7);
  assert.equal(findPullRequestForTicket("VTOS-99", pulls), null);

  const views = buildPlaneTicketViews(
    [item({ key: "VTOS-12" }), item({ key: "VTOS-99" })],
    pulls,
  );
  assert.equal(views.find((view) => view.key === "VTOS-12")?.pullRequest?.url, pulls[1].url);
  assert.equal(views.find((view) => view.key === "VTOS-99")?.pullRequest, null);
});
