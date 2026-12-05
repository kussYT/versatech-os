import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { buildAdaptiveCard } from "./adaptive-card";
import { FIXTURE_BASE_URL, FIXTURE_COCKPIT, FIXTURE_EMPTY_COCKPIT } from "./fixtures";
import { formatCivilDate, formatParisTime } from "./paris-time";
import { applyResult, initialState } from "./state";
import { WIDGET_SIZES, parseWidgetSize, type WidgetCockpit } from "./types";
import { buildBoard, buildWidgetView, pickNextAction, type WidgetView } from "./view-model";

const NOW = Date.parse("2026-12-04T13:10:00.000Z");
const ok = (data: WidgetCockpit = FIXTURE_COCKPIT) => applyResult(initialState(true), { kind: "ok", data }, NOW);
const ctx = (size: "compact" | "medium" | "large" = "medium", mode: "session" | "token" = "session") => ({
  size,
  mode,
  nowMs: NOW,
});

function board(view: WidgetView) {
  assert.equal(view.kind, "board");
  if (view.kind !== "board") throw new Error("board attendu");
  return view;
}

function message(view: WidgetView) {
  assert.equal(view.kind, "message");
  if (view.kind !== "message") throw new Error("message attendu");
  return view;
}

describe("paris-time", () => {
  test("l'heure est affichée à Paris (UTC+1 en décembre, UTC+2 en juillet)", () => {
    assert.equal(formatParisTime("2026-12-04T13:05:00.000Z"), "14:05");
    assert.equal(formatParisTime("2026-07-04T13:05:00.000Z"), "15:05");
    assert.equal(formatParisTime("pas une date"), null);
  });

  test("le jour civil vient du serveur, sans recalcul de fuseau", () => {
    assert.equal(formatCivilDate("2026-12-04"), "vendredi 4 décembre");
    assert.equal(formatCivilDate("04/12/2026"), null);
  });
});

describe("formats Compact / Moyen / Large", () => {
  test("Compact : compteurs et prochaine action seulement", () => {
    const { board: b } = board(buildWidgetView(ok(), ctx("compact")));
    assert.deepEqual(b.counts, { appointments: 3, tasks: 7 });
    assert.equal(b.nextAction?.title, "Relancer le devis fictif");
    assert.equal(b.appointments.length, 0);
    assert.equal(b.tasks.length, 0);
    assert.equal(b.footer.length, 0);
    assert.equal(b.shortcuts.length, 0);
  });

  test("Moyen : 2 rendez-vous et 3 tâches, dans l'ordre du serveur", () => {
    const { board: b } = board(buildWidgetView(ok(), ctx("medium")));
    assert.deepEqual(b.appointments.map((r) => r.id), ["evt_fixture_1", "evt_fixture_2"]);
    assert.deepEqual(b.tasks.map((r) => r.id), ["task_fixture_1", "task_fixture_2", "task_fixture_3"]);
    assert.equal(b.footer.length, 0);
  });

  test("Large : tâches plafonnées à 6, état des services, raccourcis", () => {
    const { board: b } = board(buildWidgetView(ok(), ctx("large")));
    assert.equal(b.appointments.length, 3);
    assert.equal(b.tasks.length, 6);
    assert.deepEqual(b.footer, ["Plane : 4 tickets actifs", "GitHub : 2 PR ouvertes · CI verte", "1 alerte site"]);
    assert.deepEqual(b.shortcuts.map((s) => s.path), ["/taches", "/tournee", "/calendrier"]);
    assert.equal(b.dataTime, "14:05");
  });

  test("les limites ne dépassent jamais celles de l'ADR", () => {
    const many: WidgetCockpit = {
      ...FIXTURE_COCKPIT,
      appointments: {
        count: 12,
        items: Array.from({ length: 12 }, (_, i) => ({ ...FIXTURE_COCKPIT.appointments.items[0], id: `e${i}` })),
      },
      tasks: { total: 20, items: Array.from({ length: 20 }, (_, i) => ({ ...FIXTURE_COCKPIT.tasks.items[0], id: `t${i}` })) },
    };
    assert.equal(buildBoard(many, "medium").tasks.length, 3);
    assert.equal(buildBoard(many, "medium").appointments.length, 2);
    assert.equal(buildBoard(many, "large").tasks.length, 6);
    assert.equal(buildBoard(many, "large").appointments.length, 4);
    assert.equal(buildBoard(many, "large").counts.tasks, 20);
  });

  test("ne reclasse pas : la première tâche reste la première", () => {
    const { board: b } = board(buildWidgetView(ok(), ctx("large")));
    assert.equal(b.tasks[0].id, FIXTURE_COCKPIT.tasks.items[0].id);
  });

  test("prochaine action : retard, puis aujourd'hui, jamais une tâche à venir", () => {
    const { items } = FIXTURE_COCKPIT.tasks;
    const [overdue, today, upcoming] = [items[0], items[1], items[3]];
    assert.equal(pickNextAction([upcoming, today, overdue])?.id, overdue.id);
    assert.equal(pickNextAction([upcoming, today])?.id, today.id);
    assert.equal(pickNextAction([upcoming]), null);
  });

  test("lignes : rendez-vous à l'heure de Paris, ou « Journée »", () => {
    const { board: b } = board(buildWidgetView(ok(), ctx("large")));
    assert.equal(b.appointments[0].subtitle, "10:00 · Atelier Fictif");
    assert.equal(b.appointments[2].subtitle, "Journée");
  });

  test("parseWidgetSize : valeur inconnue -> moyen", () => {
    assert.equal(parseWidgetSize("large"), "large");
    assert.equal(parseWidgetSize("xxl"), "medium");
    assert.equal(parseWidgetSize(null, "compact"), "compact");
  });
});

describe("liens profonds", () => {
  test("projet, sinon liste de tâches ou calendrier", () => {
    const { board: b } = board(buildWidgetView(ok(), ctx("large")));
    assert.equal(b.tasks[0].path, "/projets/proj_fixture_1");
    assert.equal(b.tasks[2].path, "/taches");
    assert.equal(b.appointments[1].path, "/calendrier");
    assert.equal(b.headerPath, "/");
  });

  test("une carte ne contient que des liens vers l'instance configurée", () => {
    for (const size of WIDGET_SIZES) {
      for (const linkMode of ["openUrl", "execute"] as const) {
        const card = JSON.stringify(
          buildAdaptiveCard(buildWidgetView(ok(), ctx(size, "token")), size, { baseUrl: FIXTURE_BASE_URL, linkMode }),
        );
        const urls = [...card.matchAll(/"url":"([^"]+)"/g)].map((m) => m[1]);
        assert.ok(urls.length > 0);
        for (const url of urls) assert.ok(url.startsWith(`${FIXTURE_BASE_URL}/`), url);
      }
    }
  });
});

describe("états", () => {
  test("vide : board emptyDay + HUD dans les trois formats", () => {
    for (const size of WIDGET_SIZES) {
      const { board: b } = board(buildWidgetView(ok(FIXTURE_EMPTY_COCKPIT), ctx(size)));
      assert.equal(b.emptyDay, true);
      assert.equal(b.hud.rings.length, 3);
      assert.equal(b.hud.rings[1]?.metric, "N/D");
      assert.equal(b.hud.meters.length, 2);
      assert.equal(b.hud.meters[0]?.metric, "N/D");
      assert.equal(b.hud.statusLine, null);
    }
  });

  test("une journée avec seulement Plane / GitHub reste emptyDay", () => {
    const { board: b } = board(
      buildWidgetView(ok({ ...FIXTURE_EMPTY_COCKPIT, plane: { state: "ok", total: 5 } }), ctx()),
    );
    assert.equal(b.emptyDay, true);
  });

  test("HUD : sites up, Go restants, état, RAM et charge depuis le cockpit", () => {
    const { board: b } = board(buildWidgetView(ok(), ctx("medium")));
    assert.deepEqual(
      b.hud.rings.map((ring) => [ring.id, ring.metric]),
      [
        ["sites-up", "3/4"],
        ["storage", "18.4 Go"],
        ["sites-health", "2 alertes"],
      ],
    );
    assert.deepEqual(
      b.hud.meters.map((meter) => [meter.id, meter.metric]),
      [
        ["memory", "63 %"],
        ["load", "0.48"],
      ],
    );
    assert.match(b.hud.statusLine ?? "", /3\/4 up/);
  });

  test("hors ligne : dernière carte et heure des données à Paris", () => {
    const stale = applyResult(ok(), { kind: "network" }, NOW);
    const view = board(buildWidgetView(stale, ctx("large")));
    assert.equal(view.board.counts.tasks, 7);
    assert.deepEqual(view.banner, { tone: "warning", text: "Hors ligne · données de 14:05" });
  });

  test("reconnexion (401) : mode session -> /connexion?from=/widget", () => {
    const view = message(buildWidgetView(applyResult(ok(), { kind: "unauthorized" }, NOW), ctx("medium", "session")));
    assert.equal(view.title, "Reconnexion nécessaire");
    assert.equal(view.action?.path, "/connexion?from=%2Fwidget");
  });

  test("reconnexion (401) : mode jeton -> paramètres Versatech OS", () => {
    const view = message(buildWidgetView(applyResult(ok(), { kind: "unauthorized" }, NOW), ctx("medium", "token")));
    assert.equal(view.action?.path, "/parametres");
  });

  test("403 / 404 : périmètre du jeton à revoir, sans donnée affichée", () => {
    const view = message(buildWidgetView(applyResult(ok(), { kind: "forbidden" }, NOW), ctx("large", "token")));
    assert.equal(view.title, "Périmètre du jeton à revoir");
    assert.ok(!JSON.stringify(view).includes("Atelier Fictif"));
  });

  test("non configuré, chargement et erreur sans donnée", () => {
    const titles = [initialState(false), initialState(true), applyResult(initialState(true), { kind: "server" }, NOW)].map(
      (state) => message(buildWidgetView(state, ctx("medium", "token"))).title,
    );
    assert.deepEqual(titles, ["Widget non configuré", "Chargement…", "Données indisponibles"]);
  });

  test("jeton : avertissement J-14, absent en mode session", () => {
    const soon = new Date(NOW + 10 * 86_400_000).toISOString();
    const withToken = board(buildWidgetView(ok(), { ...ctx("large", "token"), tokenExpiresAt: soon }));
    assert.match(withToken.banner?.text ?? "", /expire dans 10 jours/);
    const session = board(buildWidgetView(ok(), { ...ctx("large", "session"), tokenExpiresAt: soon }));
    assert.equal(session.banner, null);
  });

  test("Plane / GitHub en erreur : indiqué sur Large, le reste reste affiché", () => {
    const degraded: WidgetCockpit = {
      ...FIXTURE_COCKPIT,
      plane: { state: "error", total: 0 },
      github: { status: "error", openPullRequests: 0, ci: "unknown" },
      siteAlerts: { total: 0 },
    };
    const { board: b } = board(buildWidgetView(ok(degraded), ctx("large")));
    assert.deepEqual(b.footer, ["Plane indisponible", "GitHub indisponible"]);
    assert.equal(b.tasks.length, 6);
  });
});

describe("aucun secret ni montant dans les cartes", () => {
  test("une carte n'embarque ni jeton, ni en-tête, ni montant", () => {
    for (const size of WIDGET_SIZES) {
      const json = JSON.stringify(
        buildAdaptiveCard(buildWidgetView(ok(), ctx(size, "token")), size, { baseUrl: FIXTURE_BASE_URL }),
      );
      assert.ok(!/vos_|Bearer|authorization|token=|€|EUR/i.test(json), size);
    }
  });
});
