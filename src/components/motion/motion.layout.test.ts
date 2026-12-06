import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";

describe("motion refonte UX", () => {
  const root = path.resolve(process.cwd());
  const read = (file: string) => readFileSync(path.join(root, file), "utf8");
  const css = read("src/app/globals.css");
  const animate = read("src/components/motion/animate-in.tsx");
  const countUp = read("src/components/motion/count-up.tsx");
  const grow = read("src/components/motion/grow-bars.tsx");
  const home = read("src/app/page.tsx");
  const clients = read("src/app/clients/page.tsx");
  const analytics = read("src/app/analytics/page.tsx");
  const hub = read("src/components/crm/company-hub.tsx");
  const kpis = read("src/components/dashboard/home-kpis.tsx");
  const nav = read("src/components/layout/nav-item.tsx");

  test("honore prefers-reduced-motion et budget 190ms / 9px / 0.64", () => {
    assert.match(css, /prefers-reduced-motion:\s*reduce/);
    assert.match(css, /--vt-duration-enter:\s*190ms/);
    assert.match(css, /--vos-enter-distance:\s*9px/);
    assert.match(css, /@keyframes vos-motion-land[\s\S]*opacity:\s*0\.64/);
    assert.match(css, /\.vos-motion-group--run[\s\S]*animation:\s*none/);
  });

  test("expose MotionGroup / PageEnter ; CountUp sans 0→X ; GrowBars statique", () => {
    assert.match(animate, /export function MotionGroup/);
    assert.match(animate, /export function PageEnter/);
    assert.match(animate, /MOTION_STAGGER_MS = 32/);
    assert.match(countUp, /pas d’animation 0→X|pas d'animation 0→X|Affiche la valeur telle quelle/);
    assert.doesNotMatch(countUp, /requestAnimationFrame/);
    assert.match(grow, /data-motion="static"/);
    assert.doesNotMatch(kpis, /CountUp/);
  });

  test("anime les routes via PageEnter + groupes (pas fondu plein écran)", () => {
    assert.match(home, /PageEnter/);
    assert.match(home, /MotionGroup/);
    assert.match(clients, /PageEnter/);
    assert.match(analytics, /PageEnter/);
    assert.match(hub, /PageEnter/);
    assert.doesNotMatch(animate, /vos-page-enter--run/);
  });

  test("applique les hovers accent électrique sans toucher au widget", () => {
    assert.match(css, /--vos-hover-glow/);
    assert.match(css, /\.vos-hover-lift/);
    assert.match(css, /\.vos-row-hover/);
    assert.match(nav, /vos-nav-item/);
    assert.doesNotMatch(read("src/components/widget/widget-glass.css"), /vos-page-enter/);
  });
});
