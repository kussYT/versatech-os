import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";
import { ADAPTIVE_GLASS, GLASS_DARK, GLASS_LIGHT, glassCssVariables, type GlassTheme } from "./glass-tokens";

type Rgb = [number, number, number];

function parse(color: string): { rgb: Rgb; alpha: number } {
  const hex = /^#([0-9a-f]{6})$/i.exec(color);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return { rgb: [(n >> 16) & 255, (n >> 8) & 255, n & 255], alpha: 1 };
  }
  const fn = /^rgb\((\d+) (\d+) (\d+)(?: \/ ([\d.]+))?\)$/.exec(color);
  assert.ok(fn, `couleur non gérée : ${color}`);
  return { rgb: [Number(fn[1]), Number(fn[2]), Number(fn[3])], alpha: fn[4] === undefined ? 1 : Number(fn[4]) };
}

function over(top: string, base: Rgb): Rgb {
  const { rgb, alpha } = parse(top);
  return [0, 1, 2].map((i) => rgb[i] * alpha + base[i] * (1 - alpha)) as Rgb;
}

function luminance([r, g, b]: Rgb): number {
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Pire cas réaliste : le panneau (fort) posé sur le fond plein, sans halo ; les halos ne dépassent pas ces écarts. */
function check(label: string, theme: GlassTheme) {
  const canvas = parse(theme.canvasBase).rgb;
  const panel = over(theme.panelBgStrong, canvas);
  for (const key of ["text", "textMuted", "textFaint", "primary", "warning", "danger"] as const) {
    const ratio = contrast(parse(theme[key]).rgb, panel);
    assert.ok(ratio >= 4.5, `${label} : ${key} contraste ${ratio.toFixed(2)} < 4.5`);
  }
  const chip = contrast(parse(theme.chipActiveText).rgb, parse(theme.chipActiveBg).rgb);
  assert.ok(chip >= 4.5, `${label} : puce active ${chip.toFixed(2)} < 4.5`);
}

describe("jetons glass", () => {
  test("le CSS généré committed est à jour (npm run widgets:glass)", () => {
    const file = path.resolve(__dirname, "../../../src/components/widget/glass-tokens.generated.css");
    assert.equal(readFileSync(file, "utf8"), glassCssVariables());
  });

  test("contraste WCAG AA (4.5:1) en thème clair et sombre", () => {
    check("clair", GLASS_LIGHT);
    check("sombre", GLASS_DARK);
  });

  test("les thèmes exposent les mêmes variables et aucune valeur vide", () => {
    const css = glassCssVariables();
    const names = [...css.matchAll(/(--wg-[a-z-]+):/g)].map((match) => match[1]);
    const unique = new Set(names);
    for (const name of unique) assert.ok(names.filter((n) => n === name).length >= 2 || name.includes("radius") || name === "--wg-blur", name);
    assert.ok(!/:\s*;/.test(css));
  });

  test("accent DA électrique et host natif forcé en verre clair", () => {
    assert.equal(GLASS_LIGHT.primary, "#204ce8");
    assert.equal(GLASS_LIGHT.chipActiveBg, "#204ce8");
    assert.equal(GLASS_DARK.chipActiveBg, "#204ce8");
    const css = glassCssVariables();
    assert.match(css, /\.wg-root\.wg-host\s*\{[\s\S]*--wg-primary:\s*#204ce8;/);
    assert.match(css, /\.wg-root\.wg-host\s*\{[\s\S]*--wg-canvas:\s*#d8e5f4;/);
    // Le bloc host doit venir après le media dark pour gagner en cascade.
    const darkAt = css.indexOf("@media (prefers-color-scheme: dark)");
    const hostAt = css.indexOf(".wg-root.wg-host");
    assert.ok(darkAt >= 0 && hostAt > darkAt, "override host après media dark");
  });

  test("les cartes n'utilisent que des styles Adaptive Card standard", () => {
    assert.ok(["default", "emphasis", "good", "attention", "warning", "accent"].includes(ADAPTIVE_GLASS.rowStyle));
    assert.ok(ADAPTIVE_GLASS.backgroundImagePath.startsWith("/widget/"));
  });
});
