import type { WidgetCockpit } from "./types";

/** Données fictives (jamais de société, montant ou étape réels). Base des tests et des cartes d'exemple. */
export const FIXTURE_COCKPIT: WidgetCockpit = {
  generatedAt: "2026-12-04T13:05:00.000Z",
  civilDate: "2026-12-04",
  timezone: "Europe/Paris",
  appointments: {
    count: 3,
    items: [
      {
        id: "evt_fixture_1",
        title: "Point d'avancement",
        startsAt: "2026-12-04T09:00:00.000Z",
        endsAt: "2026-12-04T09:45:00.000Z",
        allDay: false,
        company: { id: "co_fixture_1", name: "Atelier Fictif" },
        project: { id: "proj_fixture_1", name: "Vitrine Atelier" },
      },
      {
        id: "evt_fixture_2",
        title: "Démo maquette",
        startsAt: "2026-12-04T14:30:00.000Z",
        endsAt: "2026-12-04T15:30:00.000Z",
        allDay: false,
        company: { id: "co_fixture_2", name: "Boulangerie Exemple" },
        project: null,
      },
      {
        id: "evt_fixture_3",
        title: "Journée salon",
        startsAt: "2026-12-03T23:00:00.000Z",
        endsAt: "2026-12-04T23:00:00.000Z",
        allDay: true,
        company: null,
        project: null,
      },
    ],
  },
  tasks: {
    total: 7,
    items: [
      { id: "task_fixture_1", title: "Relancer le devis fictif", priority: "URGENT", dueAt: "2026-12-02T10:00:00.000Z", timing: "overdue", project: { id: "proj_fixture_1", name: "Vitrine Atelier" } },
      { id: "task_fixture_2", title: "Préparer la démo", priority: "HIGH", dueAt: "2026-12-04T16:00:00.000Z", timing: "today", project: { id: "proj_fixture_2", name: "Refonte Boulangerie" } },
      { id: "task_fixture_3", title: "Envoyer les accès", priority: "NORMAL", dueAt: "2026-12-04T17:00:00.000Z", timing: "today", project: null },
      { id: "task_fixture_4", title: "Valider les textes", priority: "HIGH", dueAt: "2026-12-09T10:00:00.000Z", timing: "upcoming", project: { id: "proj_fixture_1", name: "Vitrine Atelier" } },
      { id: "task_fixture_5", title: "Ranger les assets", priority: "LOW", dueAt: null, timing: "unscheduled", project: { id: "proj_fixture_2", name: "Refonte Boulangerie" } },
      { id: "task_fixture_6", title: "Mettre à jour le planning", priority: "NORMAL", dueAt: null, timing: "unscheduled", project: null },
      { id: "task_fixture_7", title: "Archiver les maquettes", priority: "LOW", dueAt: null, timing: "unscheduled", project: null },
    ],
  },
  plane: { state: "ok", total: 4 },
  github: { status: "ok", openPullRequests: 2, ci: "success" },
  siteAlerts: { total: 1 },
  sites: {
    total: 4,
    up: 3,
    down: 1,
    unknown: 0,
    alerts: { total: 2, down: 1, ssl: 1 },
  },
  storage: { freeGiB: 18.4, totalGiB: 40, usedRatio: 0.54 },
  host: {
    memory: { freeGiB: 1.4, totalGiB: 3.8, usedRatio: 0.63 },
    load: { load1: 0.48, cores: 2, loadRatio: 0.24 },
  },
};

export const FIXTURE_EMPTY_COCKPIT: WidgetCockpit = {
  ...FIXTURE_COCKPIT,
  appointments: { count: 0, items: [] },
  tasks: { total: 0, items: [] },
  siteAlerts: { total: 0 },
  sites: { total: 0, up: 0, down: 0, unknown: 0, alerts: { total: 0, down: 0, ssl: 0 } },
  storage: null,
  host: { memory: null, load: null },
};

export const FIXTURE_BASE_URL = "https://os.example.test";
