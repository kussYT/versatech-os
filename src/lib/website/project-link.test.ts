import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SessionUser } from "@/lib/auth/types";
import {
  setCompanyWebsiteProject,
  WEBSITE_COMPANY_NOT_FOUND_MESSAGE,
  WEBSITE_PROJECT_NOT_FOUND_MESSAGE,
  type WebsiteProjectLinkStore,
  type WebsiteProjectLinkTx,
} from "./project-link";

const actor: SessionUser = {
  id: "user_1",
  name: "Marius",
  email: "marius@versatech.example",
  role: "ADMIN",
};

function createStore(seed: {
  companies: Array<{ id: string; websiteProjectId: string | null }>;
  projects: Array<{ id: string; companyId: string }>;
}) {
  const companies = new Map(seed.companies.map((row) => [row.id, { ...row }]));
  const updates: Array<{ id: string; websiteProjectId: string | null }> = [];
  const logs: Array<Record<string, unknown>> = [];

  const tx: WebsiteProjectLinkTx = {
    company: {
      findUnique: async ({ where }) => {
        const row = companies.get(where.id);
        return row ? { ...row } : null;
      },
      update: async ({ where, data }) => {
        const row = companies.get(where.id);
        if (row) {
          row.websiteProjectId = data.websiteProjectId;
        }
        updates.push({ id: where.id, websiteProjectId: data.websiteProjectId });
      },
    },
    project: {
      findFirst: async ({ where }) =>
        seed.projects.find((row) => row.id === where.id && row.companyId === where.companyId) ?? null,
    },
    activityLog: {
      create: async ({ data }) => {
        logs.push(data);
      },
    },
  };
  const store: WebsiteProjectLinkStore = { $transaction: async (fn) => fn(tx) };
  return { store, companies, updates, logs };
}

const seed = {
  companies: [
    { id: "c1", websiteProjectId: null },
    { id: "c2", websiteProjectId: "p2" },
  ],
  projects: [
    { id: "p1", companyId: "c1" },
    { id: "p2", companyId: "c2" },
  ],
};

describe("setCompanyWebsiteProject", () => {
  it("refuse sans acteur", async () => {
    const { store, updates } = createStore(seed);
    const result = await setCompanyWebsiteProject({ companyId: "c1", projectId: "p1" }, null, { store });
    assert.equal(result.ok, false);
    assert.equal(!result.ok && result.code, "AUTH_REQUIRED");
    assert.equal(updates.length, 0);
  });

  it("enregistre le projet et journalise (ancien → nouveau)", async () => {
    const { store, companies, logs } = createStore(seed);
    const result = await setCompanyWebsiteProject({ companyId: "c1", projectId: "p1" }, actor, { store });
    assert.deepEqual(result, { ok: true, data: { companyId: "c1", projectId: "p1", unchanged: false } });
    assert.equal(companies.get("c1")?.websiteProjectId, "p1");
    assert.equal(logs.length, 1);
    assert.deepEqual(logs[0], {
      actorId: "user_1",
      entityType: "Company",
      entityId: "c1",
      action: "company.website_project_changed",
      metadata: { from: null, to: "p1" },
    });
  });

  it("refuse un projet d'une autre entreprise", async () => {
    const { store, updates, logs } = createStore(seed);
    const result = await setCompanyWebsiteProject({ companyId: "c1", projectId: "p2" }, actor, { store });
    assert.equal(result.ok, false);
    assert.equal(!result.ok && result.message, WEBSITE_PROJECT_NOT_FOUND_MESSAGE);
    assert.equal(updates.length, 0);
    assert.equal(logs.length, 0);
  });

  it("refuse une entreprise inconnue", async () => {
    const { store } = createStore(seed);
    const result = await setCompanyWebsiteProject({ companyId: "nope", projectId: null }, actor, { store });
    assert.equal(!result.ok && result.code, "NOT_FOUND");
    assert.equal(!result.ok && result.message, WEBSITE_COMPANY_NOT_FOUND_MESSAGE);
  });

  it("projectId null (ou vide) rétablit l'heuristique et journalise", async () => {
    const { store, companies, logs } = createStore(seed);
    const result = await setCompanyWebsiteProject({ companyId: "c2", projectId: "  " }, actor, { store });
    assert.deepEqual(result, { ok: true, data: { companyId: "c2", projectId: null, unchanged: false } });
    assert.equal(companies.get("c2")?.websiteProjectId, null);
    assert.deepEqual(logs[0]?.metadata, { from: "p2", to: null });
  });

  it("sans changement : aucune écriture ni journal", async () => {
    const { store, updates, logs } = createStore(seed);
    const result = await setCompanyWebsiteProject({ companyId: "c2", projectId: "p2" }, actor, { store });
    assert.deepEqual(result, { ok: true, data: { companyId: "c2", projectId: "p2", unchanged: true } });
    assert.equal(updates.length, 0);
    assert.equal(logs.length, 0);
  });

  it("refuse un companyId vide", async () => {
    const { store } = createStore(seed);
    const result = await setCompanyWebsiteProject({ companyId: "", projectId: null }, actor, { store });
    assert.equal(!result.ok && result.code, "VALIDATION");
  });
});
