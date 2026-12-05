import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { SessionUser } from "@/lib/auth/types";
import { anonymousVosApiShouldReject, isVosApiPath, unauthenticatedEntry } from "@/lib/auth/paths";
import { EMPTY_GITHUB_HOME } from "@/lib/dashboard/github-home";
import { fromParisDateTime } from "@/lib/dates";
import type { WebsitePortfolio } from "@/lib/website/portfolio";
import { VOS_OPERATIONS, type ApiGrant } from "./access";
import { readCockpitForApi } from "./cockpit";
import type { CockpitScope, CockpitSources } from "./cockpit-sources";
import {
  EMPTY_SITES_MONITORING,
  siteAlertsFromPortfolio,
  siteMonitoringFromPortfolio,
  toVosCockpit,
  type CockpitEventRow,
  type CockpitSource,
  type CockpitTaskRow,
} from "./cockpit-view";

const actor: SessionUser = {
  id: "user_cockpit",
  name: "Camille Fictive",
  email: "camille.fictive@example.test",
  role: "MEMBER",
};

const now = new Date("2026-12-03T10:00:00.000Z");
const parisMidnight = fromParisDateTime(2026, 12, 3, 0, 0, 0, 0);

const grant: ApiGrant = {
  integrationId: "int_cockpit",
  tokenId: "tok_cockpit",
  operations: ["cockpit.read"],
  projectIds: ["proj_allowed"],
};

function meeting(id: string, startsAt: Date, endsAt: Date): CockpitEventRow {
  return {
    id,
    title: `RDV ${id}`,
    startsAt,
    endsAt,
    allDay: false,
    company: { id: "co_fictif", name: "Fictif SARL" },
    project: { id: "proj_allowed", name: "Vitrine fictive" },
  };
}

function task(overrides: Partial<CockpitTaskRow> & Pick<CockpitTaskRow, "id">): CockpitTaskRow {
  return {
    title: `Tâche ${overrides.id}`,
    status: "TODO",
    priority: "NORMAL",
    dueAt: null,
    assignedToId: null,
    project: null,
    ...overrides,
  };
}

function emptySources(calls: CockpitScope[] = []): CockpitSources {
  return {
    appointments: async (scope) => (calls.push(scope), []),
    tasks: async () => [],
    plane: async () => ({ state: "ok", tickets: [], pullRequestsWarning: null }),
    github: async () => EMPTY_GITHUB_HOME,
    websites: async () => ({ siteAlerts: [], sites: EMPTY_SITES_MONITORING }),
    storage: async () => null,
    host: async () => ({ memory: null, load: null }),
  };
}

const emptySource: CockpitSource = {
  appointments: [],
  tasks: { rows: [], actorId: actor.id },
  plane: { state: "unconfigured" },
  github: EMPTY_GITHUB_HOME,
  siteAlerts: [],
  sites: EMPTY_SITES_MONITORING,
  storage: null,
  host: { memory: null, load: null },
};

describe("cockpit.read — identité et droits", () => {
  test("l'opération est dans le contrat", () => {
    assert.ok((VOS_OPERATIONS as readonly string[]).includes("cockpit.read"));
  });

  test("refuse sans identité (401) sans lire aucune source", async () => {
    const calls: CockpitScope[] = [];
    const result = await readCockpitForApi({ actor: null, sources: emptySources(calls) });
    assert.equal(result.status, 401);
    assert.equal(result.body.ok, false);
    assert.equal(calls.length, 0);
  });

  test("refuse un rôle non opérateur (403)", async () => {
    const calls: CockpitScope[] = [];
    const result = await readCockpitForApi({
      actor: { ...actor, role: "GUEST" as SessionUser["role"] },
      sources: emptySources(calls),
    });
    assert.equal(result.status, 403);
    assert.equal(calls.length, 0);
  });

  test("refuse un jeton sans l'opération cockpit.read (403)", async () => {
    const calls: CockpitScope[] = [];
    const result = await readCockpitForApi({
      actor: null,
      grant: { ...grant, operations: ["today.read", "projects.search"] },
      sources: emptySources(calls),
    });
    assert.equal(result.status, 403);
    assert.equal(calls.length, 0);
  });

  test("une session n'est pas filtrée par projet et connaît l'acteur", async () => {
    const calls: CockpitScope[] = [];
    const result = await readCockpitForApi({ actor, now, sources: emptySources(calls) });
    assert.equal(result.status, 200);
    assert.deepEqual(calls, [{ actorId: actor.id, projectIds: null }]);
  });

  test("un jeton est limité à ses projets et n'a pas d'acteur", async () => {
    const calls: CockpitScope[] = [];
    const result = await readCockpitForApi({ actor: null, grant, now, sources: emptySources(calls) });
    assert.equal(result.status, 200);
    assert.deepEqual(calls, [{ actorId: null, projectIds: ["proj_allowed"] }]);
  });

  test("le jeton prime sur une session présente", async () => {
    const calls: CockpitScope[] = [];
    await readCockpitForApi({ actor, grant, now, sources: emptySources(calls) });
    assert.deepEqual(calls, [{ actorId: null, projectIds: ["proj_allowed"] }]);
  });
});

describe("cockpit.read — payload Europe/Paris", () => {
  test("le jour civil est celui de Paris, pas de l'UTC", () => {
    const lateUtc = new Date("2026-12-03T23:30:00.000Z");
    const view = toVosCockpit(emptySource, lateUtc);
    assert.equal(view.civilDate, "2026-12-04");
    assert.equal(view.timezone, "Europe/Paris");
    assert.equal(view.generatedAt, lateUtc.toISOString());
  });

  test("les rendez-vous du jour : chevauchement, minuit de Paris, tri", () => {
    const view = toVosCockpit(
      {
        ...emptySource,
        appointments: [
          meeting("pm", new Date(parisMidnight.getTime() + 15 * 3_600_000), new Date(parisMidnight.getTime() + 16 * 3_600_000)),
          meeting("am", new Date(parisMidnight.getTime() + 9 * 3_600_000), new Date(parisMidnight.getTime() + 10 * 3_600_000)),
          meeting("veille", new Date(parisMidnight.getTime() - 3_600_000), parisMidnight),
          meeting("lendemain", new Date(parisMidnight.getTime() + 86_400_000), new Date(parisMidnight.getTime() + 86_400_000 + 3_600_000)),
        ],
      },
      now,
    );
    assert.equal(view.appointments.count, 2);
    assert.deepEqual(view.appointments.items.map((item) => item.id), ["am", "pm"]);
    assert.equal(view.appointments.items[0]?.company?.name, "Fictif SARL");
  });

  test("tâches : perso, prioritaires ou échues, triées retard puis priorité", () => {
    const yesterday = new Date(parisMidnight.getTime() - 3_600_000);
    const today = new Date(parisMidnight.getTime() + 20 * 3_600_000);
    const nextWeek = new Date(parisMidnight.getTime() + 7 * 86_400_000);
    const view = toVosCockpit(
      {
        ...emptySource,
        tasks: {
          actorId: actor.id,
          rows: [
            task({ id: "future-normale", dueAt: nextWeek }),
            task({ id: "sans-echeance-normale" }),
            task({ id: "perso", assignedToId: actor.id }),
            task({ id: "autre-perso", assignedToId: "user_autre" }),
            task({ id: "urgente-future", priority: "URGENT", dueAt: nextWeek }),
            task({ id: "du-jour", priority: "LOW", dueAt: today }),
            task({ id: "retard", priority: "LOW", dueAt: yesterday }),
            task({ id: "terminee", status: "DONE", priority: "URGENT" }),
            task({ id: "annulee", status: "CANCELED", assignedToId: actor.id }),
          ],
        },
      },
      now,
    );
    assert.deepEqual(
      view.tasks.items.map((item) => item.id),
      ["retard", "du-jour", "urgente-future", "perso"],
    );
    assert.equal(view.tasks.total, 4);
    assert.deepEqual(
      view.tasks.items.map((item) => [item.timing, item.mine]),
      [
        ["overdue", false],
        ["today", false],
        ["upcoming", false],
        ["unscheduled", true],
      ],
    );
  });

  test("un jeton n'a pas de tâches « perso »", () => {
    const view = toVosCockpit(
      {
        ...emptySource,
        tasks: {
          actorId: null,
          rows: [task({ id: "assignee", assignedToId: "user_x" }), task({ id: "haute", priority: "HIGH" })],
        },
      },
      now,
    );
    assert.deepEqual(view.tasks.items.map((item) => [item.id, item.mine]), [["haute", false]]);
  });

  test("tâches plafonnées, total complet", () => {
    const rows = Array.from({ length: 12 }, (_, index) =>
      task({ id: `t${String(index).padStart(2, "0")}`, priority: "HIGH" }),
    );
    const view = toVosCockpit({ ...emptySource, tasks: { rows, actorId: null } }, now);
    assert.equal(view.tasks.items.length, 8);
    assert.equal(view.tasks.total, 12);
  });

  test("Plane : états non configuré / erreur sans détail, tickets avec PR", () => {
    assert.deepEqual(toVosCockpit({ ...emptySource, plane: { state: "unconfigured" } }, now).plane, {
      state: "unconfigured",
      total: 0,
      items: [],
      warning: null,
    });
    assert.equal(toVosCockpit({ ...emptySource, plane: { state: "error" } }, now).plane.state, "error");

    const view = toVosCockpit(
      {
        ...emptySource,
        plane: {
          state: "ok",
          pullRequestsWarning: "Certaines PR GitHub n'ont pas pu être chargées.",
          tickets: [
            {
              key: "VTOS-15",
              title: "Endpoint cockpit",
              url: "https://plane.example.test/VTOS-15",
              status: "In Progress",
              priority: "high",
              pullRequest: { number: 99, url: "https://github.example.test/pr/99", draft: false },
              linkedProject: { id: "proj_allowed", name: "Vitrine fictive" },
            },
          ],
        },
      },
      now,
    );
    assert.equal(view.plane.total, 1);
    assert.equal(view.plane.items[0]?.pullRequest?.number, 99);
    assert.equal(view.plane.items[0]?.project?.id, "proj_allowed");
    assert.match(view.plane.warning ?? "", /PR GitHub/);
  });

  test("PR/CI : résumé sans message de commit ni auteur", () => {
    const view = toVosCockpit(
      {
        ...emptySource,
        github: {
          status: "ok",
          repositoryCount: 2,
          liveRepositoryCount: 1,
          failedRepositoryCount: 1,
          openPullRequests: 3,
          ci: "failure",
          lastCommit: {
            shortSha: "abc1234",
            message: "secret message",
            url: "https://github.example.test/c",
            author: "dev",
            committedAt: "2026-12-03T09:00:00.000Z",
            repository: "kuss/fictif",
          },
        },
      },
      now,
    );
    assert.deepEqual(view.github, {
      status: "ok",
      repositoryCount: 2,
      failedRepositoryCount: 1,
      openPullRequests: 3,
      ci: "failure",
    });
    assert.ok(!JSON.stringify(view).includes("secret message"));
  });
});

describe("cockpit.read — alertes sites (VTOS-6)", () => {
  const portfolio: WebsitePortfolio = {
    counts: { IN_DEVELOPMENT: 0, LIVE: 2, MAINTENANCE: 1, INACTIVE: 0 },
    rows: [
      row("co_live_allowed", "Live Autorisé", "LIVE", "proj_allowed"),
      row("co_live_denied", "Live Refusé", "LIVE", "proj_denied"),
      row("co_maint", "En maintenance", "MAINTENANCE", "proj_allowed"),
    ],
    monitoringAlerts: [],
    unresolved: [
      { companyId: "co_unres_allowed", companyName: "Sans statut A", href: "/entreprises/co_unres_allowed", url: null, project: { id: "proj_allowed", name: "P", status: "ARCHIVED", href: "/projets/proj_allowed", source: "archived" } },
      { companyId: "co_unres_orphan", companyName: "Sans statut B", href: "/entreprises/co_unres_orphan", url: null, project: null },
    ],
  };

  function row(companyId: string, companyName: string, status: "LIVE" | "MAINTENANCE", projectId: string) {
    return {
      companyId,
      companyName,
      href: `/entreprises/${companyId}`,
      url: null,
      status,
      project: { id: projectId, name: "P", status: "COMPLETED" as const, href: `/projets/${projectId}`, source: "archived" as const },
      goLiveAt: null,
      maintenance: null,
      selectedExplicitly: false,
      monitoring: null,
    };
  }

  test("une session voit toutes les alertes, hors sites en maintenance", () => {
    const alerts = siteAlertsFromPortfolio(portfolio, null);
    assert.deepEqual(
      alerts.map((alert) => [alert.companyId, alert.kind]),
      [
        ["co_unres_allowed", "no_status"],
        ["co_unres_orphan", "no_status"],
        ["co_live_allowed", "live_without_maintenance"],
        ["co_live_denied", "live_without_maintenance"],
      ],
    );
  });

  test("un jeton ne voit que les sites de ses projets", () => {
    const alerts = siteAlertsFromPortfolio(portfolio, ["proj_allowed"]);
    assert.deepEqual(alerts.map((alert) => alert.companyId), ["co_unres_allowed", "co_live_allowed"]);
    assert.deepEqual(siteAlertsFromPortfolio(portfolio, []), []);
  });

  test("le payload porte un message lisible et le total complet", () => {
    const view = toVosCockpit({ ...emptySource, siteAlerts: siteAlertsFromPortfolio(portfolio, null) }, now);
    assert.equal(view.siteAlerts.total, 4);
    assert.match(view.siteAlerts.items[0]?.message ?? "", /sans statut/);
    assert.match(view.siteAlerts.items[2]?.message ?? "", /maintenance/);
  });
});

describe("cockpit.read — monitoring sites HUD (VTOS-14)", () => {
  const portfolio: WebsitePortfolio = {
    counts: { IN_DEVELOPMENT: 0, LIVE: 2, MAINTENANCE: 1, INACTIVE: 0 },
    rows: [
      {
        companyId: "co_up",
        companyName: "Up SARL",
        href: "/entreprises/co_up",
        url: { href: "https://up.test", host: "up.test", raw: "https://up.test" },
        status: "LIVE",
        project: { id: "proj_allowed", name: "P", status: "COMPLETED", href: "/projets/proj_allowed", source: "archived" },
        goLiveAt: null,
        maintenance: null,
        selectedExplicitly: false,
        monitoring: {
          httpStatus: 200,
          availability: "UP",
          sslValid: true,
          sslExpiresAt: "2027-06-01T00:00:00.000Z",
          responseTimeMs: 120,
          lastCheckedAt: "2026-12-03T09:00:00.000Z",
          incidents: [],
          alerts: [],
        },
      },
      {
        companyId: "co_down",
        companyName: "Down SA",
        href: "/entreprises/co_down",
        url: { href: "https://down.test", host: "down.test", raw: "https://down.test" },
        status: "LIVE",
        project: { id: "proj_allowed", name: "P", status: "COMPLETED", href: "/projets/proj_allowed", source: "archived" },
        goLiveAt: null,
        maintenance: null,
        selectedExplicitly: false,
        monitoring: {
          httpStatus: 503,
          availability: "DOWN",
          sslValid: true,
          sslExpiresAt: "2027-01-01T00:00:00.000Z",
          responseTimeMs: null,
          lastCheckedAt: "2026-12-03T09:00:00.000Z",
          incidents: [],
          alerts: [{ kind: "down", message: "Site inaccessible (HTTP 503)." }],
        },
      },
      {
        companyId: "co_ssl",
        companyName: "Ssl SARL",
        href: "/entreprises/co_ssl",
        url: { href: "https://ssl.test", host: "ssl.test", raw: "https://ssl.test" },
        status: "MAINTENANCE",
        project: { id: "proj_denied", name: "Autre", status: "COMPLETED", href: "/projets/proj_denied", source: "archived" },
        goLiveAt: null,
        maintenance: null,
        selectedExplicitly: false,
        monitoring: {
          httpStatus: 200,
          availability: "UP",
          sslValid: true,
          sslExpiresAt: "2026-12-10T00:00:00.000Z",
          responseTimeMs: 80,
          lastCheckedAt: "2026-12-03T09:00:00.000Z",
          incidents: [],
          alerts: [{ kind: "ssl", message: "Certificat SSL expire bientôt." }],
        },
      },
    ],
    monitoringAlerts: [
      {
        companyId: "co_down",
        companyName: "Down SA",
        href: "/entreprises/co_down",
        host: "down.test",
        kind: "down",
        message: "Site inaccessible (HTTP 503).",
      },
      {
        companyId: "co_ssl",
        companyName: "Ssl SARL",
        href: "/entreprises/co_ssl",
        host: "ssl.test",
        kind: "ssl",
        message: "Certificat SSL expire bientôt.",
      },
    ],
    unresolved: [],
  };

  test("agrège up/down/unknown et alertes du périmètre", () => {
    assert.deepEqual(siteMonitoringFromPortfolio(portfolio, null), {
      total: 3,
      up: 2,
      down: 1,
      unknown: 0,
      alerts: { total: 2, down: 1, ssl: 1 },
    });
  });

  test("un jeton ne compte que ses projets ; liste vide = zéro", () => {
    assert.deepEqual(siteMonitoringFromPortfolio(portfolio, ["proj_allowed"]), {
      total: 2,
      up: 1,
      down: 1,
      unknown: 0,
      alerts: { total: 1, down: 1, ssl: 0 },
    });
    assert.deepEqual(siteMonitoringFromPortfolio(portfolio, []), EMPTY_SITES_MONITORING);
  });

  test("IN_DEVELOPMENT avec URL entre dans le HUD (préprod / preview)", () => {
    const withDev: WebsitePortfolio = {
      ...portfolio,
      counts: { ...portfolio.counts, IN_DEVELOPMENT: 1 },
      rows: [
        ...portfolio.rows,
        {
          companyId: "co_preview",
          companyName: "Preview SARL",
          href: "/entreprises/co_preview",
          url: {
            href: "https://preview.example.test",
            host: "preview.example.test",
            raw: "https://preview.example.test",
          },
          status: "IN_DEVELOPMENT",
          project: {
            id: "proj_preview",
            name: "Préprod",
            status: "ACTIVE",
            href: "/projets/proj_preview",
            source: "archived",
          },
          goLiveAt: null,
          maintenance: null,
          selectedExplicitly: false,
          monitoring: {
            httpStatus: 200,
            availability: "UP",
            sslValid: true,
            sslExpiresAt: "2027-06-01T00:00:00.000Z",
            responseTimeMs: 90,
            lastCheckedAt: "2026-12-03T09:00:00.000Z",
            incidents: [],
            alerts: [],
          },
        },
        {
          companyId: "co_dev_nourl",
          companyName: "Sans URL",
          href: "/entreprises/co_dev_nourl",
          url: null,
          status: "IN_DEVELOPMENT",
          project: {
            id: "proj_nourl",
            name: "Chantier",
            status: "ACTIVE",
            href: "/projets/proj_nourl",
            source: "archived",
          },
          goLiveAt: null,
          maintenance: null,
          selectedExplicitly: false,
          monitoring: null,
        },
      ],
    };

    assert.deepEqual(siteMonitoringFromPortfolio(withDev, null), {
      total: 4,
      up: 3,
      down: 1,
      unknown: 0,
      alerts: { total: 2, down: 1, ssl: 1 },
    });
  });

  test("le payload cockpit expose sites, storage et host", () => {
    const view = toVosCockpit(
      {
        ...emptySource,
        sites: siteMonitoringFromPortfolio(portfolio, null),
        storage: { freeGiB: 12.5, totalGiB: 40, usedRatio: 0.688 },
        host: {
          memory: { freeGiB: 1.2, totalGiB: 3.8, usedRatio: 0.684 },
          load: { load1: 0.42, cores: 2, loadRatio: 0.21 },
        },
      },
      now,
    );
    assert.equal(view.sites.up, 2);
    assert.equal(view.sites.alerts.ssl, 1);
    assert.equal(view.storage?.freeGiB, 12.5);
    assert.equal(view.host.memory?.freeGiB, 1.2);
    assert.equal(view.host.load?.load1, 0.42);
  });
});

describe("cockpit.read — route HTTP", () => {
  test("le proxy refuse sans en-tête Authorization, sans rediriger", () => {
    assert.equal(isVosApiPath("/api/v1/cockpit"), true);
    assert.equal(unauthenticatedEntry("/api/v1/cockpit"), "vos-api");
    assert.equal(anonymousVosApiShouldReject("/api/v1/cockpit", null), true);
    assert.equal(anonymousVosApiShouldReject("/api/v1/cockpit", "Bearer vos_example"), false);
  });

  test("un en-tête Authorization mal formé répond 401 JSON", async () => {
    const { GET } = await import("@/app/api/v1/cockpit/route");
    const response = await GET(
      new Request("http://localhost/api/v1/cockpit", { headers: { authorization: "Bearer pas-un-jeton" } }),
    );
    assert.equal(response.status, 401);
    const body = (await response.json()) as { ok: boolean; code: string; message: string };
    assert.deepEqual(body, { ok: false, code: "AUTH_REQUIRED", message: "Jeton invalide." });
  });

  test("un jeton Basic ou vide répond 401 sans consulter la session", async () => {
    const { GET } = await import("@/app/api/v1/cockpit/route");
    const response = await GET(
      new Request("http://localhost/api/v1/cockpit", { headers: { authorization: "Basic abc" } }),
    );
    assert.equal(response.status, 401);
  });
});
