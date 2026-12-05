import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fromParisDateTime } from "@/lib/dates";
import {
  buildWebsitePortfolio,
  filterPortfolioRows,
  parsePortfolioStatusFilter,
  type WebsiteCompanyInput,
} from "./portfolio";
import { unknownMonitoring } from "./status";

const now = fromParisDateTime(2026, 12, 4, 15, 0, 0, 0);
const liveSince = fromParisDateTime(2026, 6, 10, 9, 0, 0, 0);

function company(
  overrides: Partial<WebsiteCompanyInput> & Pick<WebsiteCompanyInput, "id" | "name">,
): WebsiteCompanyInput {
  return {
    website: null,
    websiteProjectId: null,
    projects: [],
    contracts: [],
    ...overrides,
  };
}

const companies: WebsiteCompanyInput[] = [
  company({
    id: "c_live",
    name: "Boulangerie Martin",
    website: "https://www.boulangerie-martin.fr",
    projects: [{ id: "p_live", name: "Site vitrine", status: "COMPLETED", completedAt: liveSince }],
  }),
  company({
    id: "c_dev",
    name: "Atelier Dupont",
    website: "atelier-dupont.fr",
    projects: [{ id: "p_dev", name: "Refonte", status: "ACTIVE", completedAt: null }],
  }),
  company({
    id: "c_maint",
    name: "Cabinet Leroy",
    website: "https://leroy.test",
    projects: [{ id: "p_maint", name: "Site", status: "COMPLETED", completedAt: liveSince }],
    contracts: [
      {
        id: "m1",
        status: "ACTIVE",
        monthlyAmount: "89.00",
        startDate: fromParisDateTime(2026, 7, 1, 0, 0, 0, 0),
        projectId: "p_maint",
      },
    ],
  }),
  company({
    id: "c_off",
    name: "Zéphyr",
    website: "https://zephyr.test",
    projects: [{ id: "p_off", name: "Ancien site", status: "ARCHIVED", completedAt: liveSince }],
  }),
  company({ id: "c_url_only", name: "Brasserie", website: "https://brasserie.test" }),
  company({ id: "c_none", name: "Sans rien" }),
];

describe("buildWebsitePortfolio", () => {
  const portfolio = buildWebsitePortfolio(companies, now);

  it("liste les sites gérés triés par statut puis par nom", () => {
    assert.deepEqual(
      portfolio.rows.map((row) => [row.companyId, row.status]),
      [
        ["c_dev", "IN_DEVELOPMENT"],
        ["c_live", "LIVE"],
        ["c_maint", "MAINTENANCE"],
        ["c_off", "INACTIVE"],
      ],
    );
    assert.deepEqual(portfolio.counts, {
      IN_DEVELOPMENT: 1,
      LIVE: 1,
      MAINTENANCE: 1,
      INACTIVE: 1,
    });
  });

  it("expose URL, date de mise en ligne effective et contrat de maintenance", () => {
    const live = portfolio.rows.find((row) => row.companyId === "c_live");
    assert.equal(live?.url?.host, "boulangerie-martin.fr");
    assert.equal(live?.goLiveAt, liveSince.toISOString());
    assert.equal(live?.maintenance, null);

    const maint = portfolio.rows.find((row) => row.companyId === "c_maint");
    assert.equal(maint?.maintenance?.monthlyAmount, "89.00");
    assert.equal(maint?.maintenance?.started, true);

    const dev = portfolio.rows.find((row) => row.companyId === "c_dev");
    assert.equal(dev?.goLiveAt, null);
  });

  it("LIVE = COMPLETED uniquement ; supervision UNKNOWN tant qu'aucun contrôle n'existe", () => {
    for (const row of portfolio.rows) {
      assert.ok(row.monitoring === null || row.monitoring.availability === "UNKNOWN");
    }
    assert.equal(portfolio.rows.filter((row) => row.status === "LIVE").length, 1);
    assert.deepEqual(portfolio.monitoringAlerts, []);
  });

  it("URL sans projet → hors liste, listée à part, sans statut inventé", () => {
    assert.equal(portfolio.rows.some((row) => row.companyId === "c_url_only"), false);
    assert.deepEqual(
      portfolio.unresolved.map((row) => row.companyId),
      ["c_url_only"],
    );
  });

  it("ignore une entreprise sans site ni projet", () => {
    const all = [...portfolio.rows.map((row) => row.companyId), ...portfolio.unresolved.map((row) => row.companyId)];
    assert.equal(all.includes("c_none"), false);
  });

  it("le projet choisi outrepasse l'heuristique et reste marqué explicite", () => {
    const multi = company({
      id: "c_multi",
      name: "Multi",
      website: "https://multi.test",
      websiteProjectId: "p_old",
      projects: [
        { id: "p_old", name: "Ancien", status: "COMPLETED", completedAt: liveSince },
        { id: "p_new", name: "Nouveau", status: "ACTIVE", completedAt: null },
      ],
    });
    const heuristic = buildWebsitePortfolio([{ ...multi, websiteProjectId: null }], now).rows[0];
    assert.equal(heuristic?.status, "IN_DEVELOPMENT");
    assert.equal(heuristic?.selectedExplicitly, false);

    const explicit = buildWebsitePortfolio([multi], now).rows[0];
    assert.equal(explicit?.status, "LIVE");
    assert.equal(explicit?.project?.id, "p_old");
    assert.equal(explicit?.selectedExplicitly, true);
  });

  it("un projet choisi absent de la liste retombe sur l'heuristique", () => {
    const rows = buildWebsitePortfolio(
      [
        company({
          id: "c_stale",
          name: "Stale",
          website: "https://stale.test",
          websiteProjectId: "p_missing",
          projects: [{ id: "p1", name: "Site", status: "ACTIVE", completedAt: null }],
        }),
      ],
      now,
    ).rows;
    assert.equal(rows[0]?.project?.id, "p1");
    assert.equal(rows[0]?.selectedExplicitly, false);
  });
});

describe("filtres du portfolio", () => {
  it("parsePortfolioStatusFilter n'accepte que les statuts de la vue", () => {
    assert.equal(parsePortfolioStatusFilter("LIVE"), "LIVE");
    assert.equal(parsePortfolioStatusFilter(["MAINTENANCE", "LIVE"]), "MAINTENANCE");
    assert.equal(parsePortfolioStatusFilter("NO_WEBSITE"), null);
    assert.equal(parsePortfolioStatusFilter("live"), null);
    assert.equal(parsePortfolioStatusFilter(undefined), null);
  });

  it("filterPortfolioRows filtre par statut", () => {
    const { rows } = buildWebsitePortfolio(companies, now);
    assert.equal(filterPortfolioRows(rows, null).length, 4);
    assert.deepEqual(
      filterPortfolioRows(rows, "LIVE").map((row) => row.companyId),
      ["c_live"],
    );
  });
});

describe("buildWebsitePortfolio — alertes de supervision (VTOS-14)", () => {
  const completed = (id: string) => ({
    id,
    name: "Site",
    status: "COMPLETED" as const,
    completedAt: liveSince,
    createdAt: liveSince,
    updatedAt: liveSince,
    startDate: null,
  });
  const monitored = (alerts: { kind: "down" | "ssl"; message: string }[]) => ({
    ...unknownMonitoring(),
    availability: (alerts.some((alert) => alert.kind === "down") ? "DOWN" : "UP") as "UP" | "DOWN",
    lastCheckedAt: "2026-12-04T13:50:00.000Z",
    alerts,
  });

  it("remonte DOWN avant SSL pour les sites monitorés (dev / live / maintenance)", () => {
    const portfolio = buildWebsitePortfolio(
      [
        company({
          id: "c_ssl",
          name: "Zèbre",
          website: "https://zebre.test",
          projects: [completed("p_ssl")],
          monitoring: monitored([{ kind: "ssl", message: "Certificat SSL expire dans 5 j." }]),
        }),
        company({
          id: "c_down",
          name: "Abeille",
          website: "https://abeille.test",
          projects: [completed("p_down")],
          monitoring: monitored([{ kind: "down", message: "Site indisponible : HTTP 503." }]),
        }),
        company({
          id: "c_dev",
          name: "En chantier",
          website: "https://chantier.test",
          projects: [{ ...completed("p_dev"), status: "ACTIVE", completedAt: null }],
          monitoring: monitored([{ kind: "down", message: "Site injoignable." }]),
        }),
        company({
          id: "c_inactive",
          name: "Archivé",
          website: "https://archive.test",
          projects: [{ ...completed("p_arch"), status: "ARCHIVED" }],
          monitoring: monitored([{ kind: "down", message: "Hors périmètre." }]),
        }),
      ],
      now,
    );

    assert.deepEqual(
      portfolio.monitoringAlerts.map((alert) => [alert.companyId, alert.kind]),
      [
        ["c_down", "down"],
        ["c_dev", "down"],
        ["c_ssl", "ssl"],
      ],
    );
    assert.equal(portfolio.monitoringAlerts[0]?.host, "abeille.test");
    assert.equal(portfolio.rows.find((row) => row.companyId === "c_down")?.monitoring?.availability, "DOWN");
  });
});
