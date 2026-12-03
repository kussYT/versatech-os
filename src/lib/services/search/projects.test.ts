import assert from "node:assert/strict";
import { describe, test } from "node:test";

import type { SessionUser } from "@/lib/auth/types";
import { loadMatchingProjects } from "@/lib/queries/project-search";
import { SearchService } from "./index";

const actor: SessionUser = {
  id: "user_test",
  name: "Camille Test",
  email: "camille@example.test",
  role: "MEMBER",
};

const atelier = { id: "atelier", name: "Atelier Horizon" };
const refonte = { id: "projet-refonte", name: "Refonte du site", company: atelier };
const maintenance = { id: "projet-maintenance", name: "Maintenance", company: atelier };

function createDeps(query: string, projects: Array<typeof refonte>, includeDescription = false) {
  let reads = 0;
  const deps: NonNullable<Parameters<typeof SearchService.searchProjects>[1]> = {
    store: {
      project: {
        findMany: async ({ where, take, orderBy, select }) => {
          reads += 1;
          const filter = { contains: query, mode: "insensitive" };
          assert.deepEqual(where, {
            OR: [
              { name: filter },
              { company: { name: filter } },
              ...(includeDescription ? [{ description: filter }] : []),
            ],
          });
          assert.deepEqual(orderBy, [{ name: "asc" }, { id: "asc" }]);
          assert.deepEqual(select, {
            id: true,
            name: true,
            company: { select: { id: true, name: true } },
          });
          return projects.slice(0, take);
        },
      },
    },
  };
  return { deps, countReads: () => reads };
}

describe("SearchService.searchProjects", () => {
  test("renvoie le seul projet trouvé par son nom", async () => {
    const { deps, countReads } = createDeps("Refonte du site", [refonte]);

    const result = await SearchService.searchProjects(
      { actor, query: "  Refonte   du site " },
      deps,
    );

    assert.deepEqual(result, { status: "unique", projects: [refonte] });
    assert.equal(countReads(), 1);
  });

  test("renvoie zéro candidat pour une recherche sans correspondance", async () => {
    const { deps, countReads } = createDeps("Introuvable", []);

    const result = await SearchService.searchProjects({ actor, query: "Introuvable" }, deps);

    assert.deepEqual(result, { status: "none", projects: [] });
    assert.equal(countReads(), 1);
  });

  test("renvoie les deux projets d'un client sans en choisir un", async () => {
    const { deps, countReads } = createDeps("atelier horizon", [maintenance, refonte]);

    const result = await SearchService.searchProjects({ actor, query: "atelier horizon" }, deps);

    assert.deepEqual(result, { status: "ambiguous", projects: [maintenance, refonte] });
    assert.equal(countReads(), 1);
  });

  test("ignore les requêtes trop courtes et refuse un acteur sans identifiant", async () => {
    const { deps, countReads } = createDeps("", []);

    assert.deepEqual(await SearchService.searchProjects({ actor, query: " a " }, deps), {
      status: "none",
      projects: [],
    });
    await assert.rejects(
      SearchService.searchProjects({ actor: { ...actor, id: "" }, query: "Refonte" }, deps),
    );
    assert.equal(countReads(), 0);
  });
});

test("la recherche globale peut conserver les correspondances par description", async () => {
  const { deps, countReads } = createDeps("Boutique en ligne", [refonte], true);

  const projects = await loadMatchingProjects("Boutique en ligne", {
    ...deps,
    includeDescription: true,
  });

  assert.deepEqual(projects, [refonte]);
  assert.equal(countReads(), 1);
});
