import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";

describe("navigation mobile", () => {
  const root = path.resolve(process.cwd());
  const read = (file: string) => readFileSync(path.join(root, file), "utf8");
  const topbar = read("src/components/layout/app-topbar.tsx");
  const shell = read("src/components/layout/app-shell.tsx");
  const tabBar = read("src/components/layout/mobile-tab-bar.tsx");
  const search = read("src/components/layout/global-search.tsx");
  const create = read("src/components/layout/quick-create-menu.tsx");
  const notifications = read("src/components/layout/notifications-menu.tsx");
  const account = read("src/components/layout/user-menu.tsx");
  const sidebar = read("src/components/layout/app-sidebar.tsx");
  const css = read("src/app/globals.css");

  test("retire le menu du haut et garde le menu principal dans la barre du bas", () => {
    assert.doesNotMatch(topbar, /Ouvrir la navigation/);
    assert.doesNotMatch(topbar, /onOpenNav/);
    assert.match(shell, /MobileTabBar onOpenNav=\{/);
    assert.match(shell, /MobileNavDrawer/);
    assert.match(tabBar, /Ouvrir le menu complet/);
    assert.match(tabBar, />Menu</);
    assert.match(tabBar, /lg:hidden/);
    assert.match(sidebar, /lg:flex/);
  });

  test("laisse un + à droite et des noms accessibles pour les icônes", () => {
    assert.doesNotMatch(create, />Nouveau</);
    assert.match(create, /<Plus /);
    assert.match(create, /aria-label="Créer"/);
    assert.match(
      topbar,
      /<GlobalSearch \/>[\s\S]*(?:notifications \?\? <NotificationsMenu|NotificationsMenu)[\s\S]*<UserMenu[\s\S]*<QuickCreateMenu \/>/,
    );
    assert.match(search, /aria-label="Recherche globale"/);
    assert.match(search, /max-sm:size-9/);
    assert.match(search, /sm:flex-1/);
    assert.match(search, /Rechercher…/);
    assert.match(notifications, /aria-label=\{count > 0 \? `Notifications \(\$\{count\}\)` : "Notifications"\}/);
    assert.match(account, /aria-label=\{`Compte de \$\{user\.name\}`\}/);
  });

  test("cale les menus de la barre haute dans l'écran du téléphone", () => {
    assert.match(create, /vt-popover/);
    assert.match(notifications, /vt-popover/);
    assert.match(account, /vt-popover/);
    assert.match(css, /\.vt-popover[\s\S]*position:\s*absolute/);
    assert.match(css, /@media \(max-width: 639px\)[\s\S]*\.vt-popover[\s\S]*position:\s*fixed/);
    assert.match(css, /\.vt-popover[\s\S]*overflow-x:\s*hidden/);
  });
});
