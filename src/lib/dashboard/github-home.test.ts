import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  aggregateCiState,
  summarizeGitHubHome,
  type GitHubHomeRepoInput,
} from "@/lib/dashboard/github-home";

function repo(overrides: Partial<GitHubHomeRepoInput> = {}): GitHubHomeRepoInput {
  return {
    owner: "kussYT",
    name: "versatech-os",
    live: "ok",
    commits: [],
    pullRequests: [],
    pullRequestsError: null,
    ...overrides,
  };
}

function commit(shortSha: string, committedAt: string) {
  return { shortSha, message: `msg ${shortSha}`, url: `https://x/${shortSha}`, author: null, committedAt };
}

describe("aggregateCiState", () => {
  test("échec > en cours > inconnu > succès", () => {
    assert.equal(aggregateCiState(["success", "failure", "pending"]), "failure");
    assert.equal(aggregateCiState(["success", "pending"]), "pending");
    assert.equal(aggregateCiState(["success", "unknown"]), "unknown");
    assert.equal(aggregateCiState(["success", "none"]), "success");
  });

  test("sans PR ou sans CI : none", () => {
    assert.equal(aggregateCiState([]), "none");
    assert.equal(aggregateCiState(["none", "none"]), "none");
  });
});

describe("summarizeGitHubHome", () => {
  test("GITHUB_TOKEN absent : dépôts comptés, pas de PR ni de CI inventées", () => {
    const summary = summarizeGitHubHome({
      configured: false,
      items: [repo({ live: "unconfigured" })],
    });
    assert.equal(summary.status, "unconfigured");
    assert.equal(summary.repositoryCount, 1);
    assert.equal(summary.openPullRequests, 0);
    assert.equal(summary.ci, "none");
    assert.equal(summary.lastCommit, null);
  });

  test("aucun dépôt lié", () => {
    assert.equal(summarizeGitHubHome({ configured: true, items: [] }).status, "empty");
    assert.equal(summarizeGitHubHome({ configured: false, items: [] }).status, "unconfigured");
  });

  test("tous les dépôts en erreur API : statut error", () => {
    const summary = summarizeGitHubHome({
      configured: true,
      items: [repo({ live: "error" }), repo({ live: "error", name: "b" })],
    });
    assert.equal(summary.status, "error");
    assert.equal(summary.failedRepositoryCount, 2);
    assert.equal(summary.openPullRequests, 0);
  });

  test("agrège PR ouvertes, CI globale et dernier commit entre dépôts", () => {
    const summary = summarizeGitHubHome({
      configured: true,
      items: [
        repo({
          pullRequests: [{ ci: { state: "success" } }, { ci: { state: "pending" } }],
          commits: [commit("aaa1111", "2026-12-01T10:00:00Z")],
        }),
        repo({
          name: "autre",
          pullRequests: [{ ci: { state: "failure" } }],
          commits: [commit("bbb2222", "2026-12-03T09:00:00Z"), commit("ccc3333", "2026-12-02T09:00:00Z")],
        }),
        repo({ name: "ko", live: "error" }),
      ],
    });
    assert.equal(summary.status, "ok");
    assert.equal(summary.repositoryCount, 3);
    assert.equal(summary.liveRepositoryCount, 2);
    assert.equal(summary.failedRepositoryCount, 1);
    assert.equal(summary.openPullRequests, 3);
    assert.equal(summary.ci, "failure");
    assert.equal(summary.lastCommit?.shortSha, "bbb2222");
    assert.equal(summary.lastCommit?.repository, "kussYT/autre");
  });

  test("erreur de chargement des PR : CI inconnue plutôt que verte", () => {
    const summary = summarizeGitHubHome({
      configured: true,
      items: [repo({ pullRequestsError: "boom" })],
    });
    assert.equal(summary.ci, "unknown");
  });
});
