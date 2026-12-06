import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";

describe("motion polish (VA-70)", () => {
  const root = path.resolve(process.cwd());
  const read = (file: string) => readFileSync(path.join(root, file), "utf8");
  const css = read("src/app/globals.css");
  const home = read("src/app/page.tsx");
  const clients = read("src/app/clients/page.tsx");
  const analytics = read("src/app/analytics/page.tsx");
  const hub = read("src/components/crm/company-hub.tsx");
  const chart = read("src/components/dashboard/collections-chart.tsx");
  const bars = read("src/components/analytics/bar-list.tsx");
  const kpis = read("src/components/dashboard/home-kpis.tsx");
  const kpiCard = read("src/components/ui/kpi-card.tsx");
  const nav = read("src/components/layout/nav-item.tsx");

  test("honore prefers-reduced-motion pour entrées et barres", () => {
    assert.match(css, /prefers-reduced-motion:\s*reduce/);
    assert.match(css, /\.vos-page-enter--run[\s\S]*animation:\s*none/);
    assert.match(css, /\.vos-animate-in[\s\S]*transition:\s*none/);
    assert.match(css, /\.vos-grow-bars[\s\S]*\.vos-bar-grow[\s\S]*transition:\s*none/);
    assert.match(css, /--vt-duration-enter:\s*0ms/);
    assert.match(css, /--vt-duration-bar:\s*0ms/);
  });

  test("expose les primitives partagées CountUp / PageEnter / GrowBars", () => {
    assert.match(read("src/components/motion/count-up.tsx"), /export function CountUp/);
    assert.match(read("src/components/motion/animate-in.tsx"), /export function PageEnter/);
    assert.match(read("src/components/motion/grow-bars.tsx"), /export function GrowBars/);
    // Accueil : pas de CountUp (contrat composition Aujourd'hui). KPI card ailleurs OK.
    assert.doesNotMatch(kpis, /CountUp/);
    assert.match(kpiCard, /<CountUp value=\{value\}/);
  });

  test("anime les routes principales et les barres", () => {
    assert.match(home, /PageEnter/);
    assert.match(clients, /PageEnter/);
    assert.match(analytics, /PageEnter/);
    assert.match(hub, /PageEnter/);
    assert.match(chart, /vos-bar-grow/);
    assert.match(chart, /GrowBars/);
    assert.match(bars, /vos-bar-grow/);
    assert.match(bars, /axis="x"/);
  });

  test("applique les hovers accent électrique sans toucher au widget", () => {
    assert.match(css, /--vos-hover-glow/);
    assert.match(css, /\.vos-hover-lift/);
    assert.match(css, /\.vos-row-hover/);
    assert.match(nav, /vos-nav-item/);
    assert.doesNotMatch(read("src/components/widget/widget-glass.css"), /vos-page-enter/);
  });
});
