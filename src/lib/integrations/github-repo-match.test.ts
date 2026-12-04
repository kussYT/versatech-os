import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MAX_REPOSITORY_SUGGESTIONS,
  scoreRepositoryName,
  slugifyForMatch,
  suggestRepositories,
  tokenizeForMatch,
  type GitHubRepositoryCandidate,
} from "@/lib/integrations/github-repo-match";

function repo(name: string, overrides: Partial<GitHubRepositoryCandidate> = {}): GitHubRepositoryCandidate {
  return {
    owner: "versatech",
    name,
    url: `https://github.com/versatech/${name}`,
    description: null,
    isPrivate: true,
    archived: false,
    pushedAt: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("tokenizeForMatch / slugifyForMatch", () => {
  it("normalise accents, casse et séparateurs, et ignore les articles", () => {
    assert.deepEqual(tokenizeForMatch("Café de la Plage — Refonte"), ["cafe", "plage", "refonte"]);
    assert.equal(slugifyForMatch("Site_Client.v2"), "site-client-v2");
  });
});

describe("scoreRepositoryName", () => {
  it("donne 1 pour un slug identique et 0.95 pour la même suite de lettres", () => {
    assert.equal(scoreRepositoryName("Site Dupont", null, "site-dupont"), 1);
    assert.equal(scoreRepositoryName("Site Dupont", null, "sitedupont"), 0.95);
  });

  it("score un nom proche mais pas identique entre le seuil et 0.95", () => {
    const score = scoreRepositoryName("Boulangerie Martin", null, "boulangerie-martin-site");
    assert.ok(score >= 0.5 && score < 0.95, `score=${score}`);
  });

  it("utilise le nom de l'entreprise comme indice secondaire", () => {
    const withCompany = scoreRepositoryName("Refonte site", "Dupont", "dupont-site");
    const without = scoreRepositoryName("Refonte site", null, "dupont-site");
    assert.ok(withCompany > without);
  });

  it("donne 0 pour des noms sans rapport ou vides", () => {
    assert.equal(scoreRepositoryName("Boulangerie Martin", "Martin SARL", "api-gateway"), 0);
    assert.equal(scoreRepositoryName("", null, "site"), 0);
  });
});

describe("suggestRepositories", () => {
  const input = { projectName: "Site Dupont", companyName: "Dupont SARL" };

  it("ne suggère rien sans candidat proche", () => {
    const result = suggestRepositories([repo("api-gateway"), repo("infra")], input);
    assert.deepEqual(result.suggestions, []);
    assert.equal(result.needsChoice, false);
  });

  it("suggère un seul dépôt sans collision", () => {
    const result = suggestRepositories([repo("site-dupont"), repo("infra")], input);
    assert.equal(result.suggestions.length, 1);
    assert.equal(result.suggestions[0]?.name, "site-dupont");
    assert.equal(result.suggestions[0]?.reason, "exact");
    assert.equal(result.needsChoice, false);
  });

  it("signale une collision quand plusieurs dépôts sont proches", () => {
    const result = suggestRepositories(
      [
        repo("site-dupont-v2", { pushedAt: "2026-03-01T00:00:00Z" }),
        repo("site-dupont"),
        repo("dupont-site", { owner: "autre-org" }),
      ],
      input,
    );
    assert.equal(result.needsChoice, true);
    assert.equal(result.suggestions[0]?.name, "site-dupont");
    assert.equal(result.suggestions.length, 3);
  });

  it("limite à 3 suggestions et ordonne par score puis récence", () => {
    const candidates = [
      repo("site-dupont-v1", { pushedAt: "2026-01-01T00:00:00Z" }),
      repo("site-dupont-v2", { pushedAt: "2026-04-01T00:00:00Z" }),
      repo("site-dupont-v3", { pushedAt: "2026-02-01T00:00:00Z" }),
      repo("site-dupont-v4", { pushedAt: "2026-03-01T00:00:00Z" }),
    ];
    const result = suggestRepositories(candidates, input);
    assert.equal(result.suggestions.length, MAX_REPOSITORY_SUGGESTIONS);
    assert.deepEqual(
      result.suggestions.map((s) => s.name),
      ["site-dupont-v2", "site-dupont-v4", "site-dupont-v3"],
    );
  });

  it("n'expose jamais un dépôt déjà rattaché (insensible à la casse) et dédoublonne", () => {
    const result = suggestRepositories(
      [repo("site-dupont"), repo("Site-Dupont"), repo("site-dupont-v2")],
      { ...input, excludeFullNames: ["VersaTech/SITE-DUPONT"] },
    );
    assert.deepEqual(
      result.suggestions.map((s) => s.name),
      ["site-dupont-v2"],
    );
  });

  it("place les dépôts archivés après les actifs à score égal", () => {
    const result = suggestRepositories(
      [
        repo("site-dupont-old", { archived: true, pushedAt: "2026-06-01T00:00:00Z" }),
        repo("site-dupont-new", { pushedAt: "2025-01-01T00:00:00Z" }),
      ],
      input,
    );
    assert.equal(result.suggestions[0]?.name, "site-dupont-new");
  });
});

describe("aucun rattachement silencieux", () => {
  const read = (path: string) => readFileSync(path, "utf8");

  it("le panneau de suggestions ne soumet jamais seul le formulaire", () => {
    const source = read("src/components/projects/repository-suggestions.tsx");
    assert.doesNotMatch(source, /useEffect|requestSubmit|\.submit\(|setTimeout/);
    assert.match(source, /type="submit"/);
  });

  it("la requête de suggestions ne crée aucun repository ni n'appelle l'action d'association", () => {
    const source = read("src/lib/queries/github.ts");
    assert.doesNotMatch(source, /repository\.create|associateGitHubRepository|\.upsert\(/);
  });
});
