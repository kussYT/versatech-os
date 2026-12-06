import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";

describe("home composition Aujourd'hui (VA-71)", () => {
  const root = path.resolve(process.cwd());
  const read = (file: string) => readFileSync(path.join(root, file), "utf8");
  const page = read("src/app/page.tsx");
  const hero = read("src/components/dashboard/home-hero.tsx");
  const kpis = read("src/components/dashboard/home-kpis.tsx");
  const calendar = read("src/components/dashboard/home-calendar-card.tsx");
  const actions = read("src/components/dashboard/home-priority-actions.tsx");
  const watch = read("src/components/dashboard/home-watch.tsx");
  const query = read("src/lib/queries/dashboard-home.ts");

  test("compose header + priorités/agenda + 4 KPI + actions/surveillance", () => {
    assert.match(page, /Bonjour,/);
    assert.match(page, /Voir les clients/);
    assert.match(page, /HomeHero/);
    assert.match(page, /HomeCalendarCard/);
    assert.match(page, /HomeKpis/);
    assert.match(page, /HomePriorityActions/);
    assert.match(page, /HomeWatch/);
    assert.match(page, /includeSecondaryModules:\s*false/);
  });

  test("retire les modules hors composition de la page d'accueil", () => {
    assert.doesNotMatch(page, /CollectionsChart/);
    assert.doesNotMatch(page, /HomeRecentClients/);
    assert.doesNotMatch(page, /HomeRecentActivity/);
    assert.doesNotMatch(page, /HomeGitHubCard/);
    assert.doesNotMatch(page, /HomePlaneTickets/);
    assert.doesNotMatch(page, /HomePersonalTasks/);
    assert.doesNotMatch(page, /HomeTourCard/);
    assert.doesNotMatch(page, /HomeActiveProjects/);
    assert.doesNotMatch(page, /loadGitHubHomeSummary/);
    assert.doesNotMatch(page, /loadPersonalHomeTasks/);
  });

  test("hero priorité en dégradé nuit sans photo ni score inventé", () => {
    assert.doesNotMatch(hero, /dashboard-hero-mountains/);
    assert.doesNotMatch(hero, /next\/image/);
    assert.doesNotMatch(hero, /Objectifs de démo/);
    assert.doesNotMatch(hero, /68\s*%/);
    assert.doesNotMatch(hero, /conic-gradient/);
    assert.match(hero, /Voir les priorités/);
    assert.match(hero, /Priorité du jour/);
    assert.match(hero, /vos-home-hero/);
    assert.match(hero, /HomeFinanceRing/);
    assert.match(hero, /buildFinanceRingSnapshot/);
    assert.match(page, /finance=\{home\.finance\}/);
    assert.doesNotMatch(hero, /Projets actifs[\s\S]*RDV du jour/);
  });

  test("KPI : exactement les 4 libellés brief, CA encaissé mis en avant, sans CountUp", () => {
    assert.match(kpis, /Projets actifs/);
    assert.match(kpis, /Devis en attente/);
    assert.match(kpis, /CA encaissé/);
    assert.match(kpis, /Actions prioritaires/);
    assert.doesNotMatch(kpis, /Signé non encaissé/);
    assert.doesNotMatch(kpis, /CountUp/);
    assert.match(kpis, /highlight:\s*true/);
    assert.match(kpis, /Paiements confirmés uniquement/);
    // Chiffre = retard + aujourd'hui (pas overdue seul, sinon 0 avec « 1 aujourd'hui »).
    assert.match(
      kpis,
      /priorityCount\s*=\s*urgentFollowUps\.count\s*\+\s*urgentFollowUps\.todayCount/,
    );
    assert.match(kpis, /value:\s*String\(priorityCount\)/);
  });

  test("agenda et actions plafonnés à 3, surveillance à 2", () => {
    assert.match(calendar, /AGENDA_DISPLAY_LIMIT\s*=\s*3/);
    assert.match(actions, /ACTIONS_DISPLAY_LIMIT\s*=\s*3/);
    assert.match(watch, /WATCH_LIMIT\s*=\s*2/);
    assert.match(query, /AGENDA_LIMIT\s*=\s*3/);
    assert.match(query, /PRIORITY_ACTION_LIMIT\s*=\s*3/);
  });
});
