import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";

describe("navigation loading & notifications (refonte UX)", () => {
  const root = path.resolve(process.cwd());
  const read = (file: string) => readFileSync(path.join(root, file), "utf8");

  test("layout ne bloque plus sur loadNotificationItems", () => {
    const layout = read("src/app/layout.tsx");
    assert.doesNotMatch(layout, /await loadNotificationItems/);
    assert.match(layout, /NotificationsSlot/);
    assert.match(read("src/components/layout/notifications-slot.tsx"), /Suspense/);
    assert.match(read("src/components/layout/notifications-slot.tsx"), /loadNotificationItems/);
  });

  test("squelette racine suit la silhouette Aujourd’hui (4 KPI, pas 6)", () => {
    const loading = read("src/app/loading.tsx");
    assert.match(loading, /length:\s*4/);
    assert.doesNotMatch(loading, /length:\s*6/);
    assert.match(loading, /2\.1fr/);
  });

  test("chaque écran maquette a un loading.tsx dédié", () => {
    const files = [
      "src/app/clients/loading.tsx",
      "src/app/entreprises/[id]/loading.tsx",
      "src/app/projets/loading.tsx",
      "src/app/taches/loading.tsx",
      "src/app/calendrier/loading.tsx",
      "src/app/analytics/loading.tsx",
    ];
    for (const file of files) {
      assert.ok(existsSync(path.join(root, file)), `manquant: ${file}`);
    }
  });

  test("fiche entreprise et projet dédupliquent le detail via cache()", () => {
    assert.match(read("src/app/entreprises/[id]/page.tsx"), /cache\(getCompanyDetail\)/);
    assert.match(read("src/app/projets/[id]/page.tsx"), /cache\(getProjectDetail\)/);
  });

  test("accueil intégré n’appelle pas loadGitHubHomeSummary", () => {
    const home = read("src/app/page.tsx");
    assert.doesNotMatch(home, /loadGitHubHomeSummary/);
    assert.match(home, /includeSecondaryModules:\s*false/);
  });
});
