import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";

describe("UX refonte UI (classification §6C)", () => {
  const root = path.resolve(process.cwd());
  const read = (file: string) => readFileSync(path.join(root, file), "utf8");

  test("Clients : cartes nom/contact/projet/échéance, pas de CA signé en surface", () => {
    const explorer = read("src/components/clients/client-explorer.tsx");
    assert.match(explorer, /Prochaine action/);
    assert.match(explorer, /vos-list-card-hover/);
    assert.doesNotMatch(explorer, /signedRevenue|formatMoney/);
    assert.doesNotMatch(explorer, /<table/);
  });

  test("Projets : jalon réel + filtres à la demande", () => {
    const explorer = read("src/components/projects/project-explorer.tsx");
    assert.match(explorer, /nextMilestone/);
    assert.match(explorer, /Filtrer/);
    assert.match(explorer, /filtersOpen/);
  });

  test("Tâches : portée et secondaire derrière contrôles", () => {
    const board = read("src/components/projects/task-board.tsx");
    assert.match(board, /Tout afficher/);
    assert.match(board, /PRIMARY_SECTIONS/);
    assert.match(board, /SECONDARY_SECTIONS/);
    assert.doesNotMatch(board, /TaskStatusBadge/);
  });

  test("Agenda : tâches hors panneau RDV", () => {
    const view = read("src/components/calendar/calendar-view.tsx");
    assert.match(view, /kind !== "task"/);
    assert.match(view, /ouvrir Tâches|\/taches/);
    assert.doesNotMatch(view, /Aujourd&apos;hui[\s\S]*CalendarDayPanel[\s\S]*CalendarDayPanel/);
  });

  test("Analytique : finance d’abord, commercial replié", () => {
    const view = read("src/components/analytics/analytics-view.tsx");
    const financeIdx = view.indexOf('id="analytics-finance"');
    const commercialIdx = view.indexOf('id="analytics-commercial"');
    assert.ok(financeIdx > 0 && commercialIdx > financeIdx);
    assert.match(view, /<details[\s\S]*Commercial, pipeline/);
    assert.match(view, /devis ≠/);
  });

  test("Fiche : TTC / encaissé / solde immédiats ; docs en details", () => {
    const hub = read("src/components/crm/company-hub.tsx");
    assert.match(hub, /Devis et paiements/);
    assert.match(hub, /finance\.signed/);
    assert.match(hub, /finance\.collected/);
    assert.match(hub, /<details[\s\S]*Documents/);
    assert.match(hub, /MotionGroup/);
  });
});
