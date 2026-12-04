import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildPlaneTicketUrl,
  extractPlaneIdentifier,
  resolvePlaneTicket,
  summarizeCi,
  summarizeReviews,
} from "@/lib/integrations/github-pulls";

describe("extractPlaneIdentifier", () => {
  it("prefers the title over the branch", () => {
    assert.equal(
      extractPlaneIdentifier("feat(github): PR ouvertes (VTOS-4)", "cursor/vtos-9-other"),
      "VTOS-4",
    );
  });

  it("falls back to the branch and normalises case", () => {
    assert.equal(extractPlaneIdentifier("Enrichir GitHub", "cursor/vtos-4-github-prs-7774"), "VTOS-4");
  });

  it("supports other project keys", () => {
    assert.equal(extractPlaneIdentifier("[ABC-12] fix", "main"), "ABC-12");
  });

  it("ignores lookalikes embedded in words and returns null without ticket", () => {
    assert.equal(extractPlaneIdentifier("Support UTF-8 export", "feature/utf-8"), null);
    assert.equal(extractPlaneIdentifier("Update docs", "docs/readme"), null);
  });
});

describe("resolvePlaneTicket", () => {
  it("builds the Plane browse URL with default and custom workspace", () => {
    assert.deepEqual(resolvePlaneTicket("VTOS-4 test", "x"), {
      identifier: "VTOS-4",
      url: "https://app.plane.so/versatech/browse/VTOS-4/",
    });
    assert.equal(buildPlaneTicketUrl("VTOS-4", "autre"), "https://app.plane.so/autre/browse/VTOS-4/");
    assert.equal(resolvePlaneTicket("rien", "rien"), null);
  });
});

describe("summarizeCi", () => {
  it("reports none when nothing is reported", () => {
    assert.equal(summarizeCi([], { state: "pending", total_count: 0 }).state, "none");
    assert.equal(summarizeCi([], null).state, "none");
  });

  it("reports success when all completed runs pass or are skipped", () => {
    const summary = summarizeCi(
      [
        { status: "completed", conclusion: "success" },
        { status: "completed", conclusion: "skipped" },
      ],
      null,
    );
    assert.deepEqual(summary, { state: "success", total: 2, failed: 0, pending: 0 });
  });

  it("reports pending while a run is in progress", () => {
    const summary = summarizeCi(
      [
        { status: "completed", conclusion: "success" },
        { status: "in_progress", conclusion: null },
      ],
      null,
    );
    assert.equal(summary.state, "pending");
    assert.equal(summary.pending, 1);
  });

  it("failure wins over pending, including combined status", () => {
    assert.equal(
      summarizeCi([{ status: "queued", conclusion: null }], { state: "failure", total_count: 1 }).state,
      "failure",
    );
    assert.equal(
      summarizeCi([{ status: "completed", conclusion: "timed_out" }], null).failed,
      1,
    );
  });
});

describe("summarizeReviews", () => {
  it("keeps the latest decision per reviewer", () => {
    const summary = summarizeReviews([
      { state: "CHANGES_REQUESTED", user: { login: "a" } },
      { state: "APPROVED", user: { login: "a" } },
      { state: "APPROVED", user: { login: "b" } },
      { state: "CHANGES_REQUESTED", user: { login: "c" } },
      { state: "COMMENTED", user: { login: "c" } },
    ]);
    assert.deepEqual(summary, { approved: 2, changesRequested: 1, commented: 1 });
  });

  it("drops dismissed reviews and ignores pending or anonymous ones", () => {
    const summary = summarizeReviews([
      { state: "APPROVED", user: { login: "a" } },
      { state: "DISMISSED", user: { login: "a" } },
      { state: "PENDING", user: { login: "b" } },
      { state: "APPROVED", user: null },
    ]);
    assert.deepEqual(summary, { approved: 0, changesRequested: 0, commented: 0 });
  });
});
