import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";

describe("fond ambient OS (VA-73)", () => {
  const root = path.resolve(process.cwd());
  const css = readFileSync(path.join(root, "src/app/globals.css"), "utf8");
  const shell = readFileSync(path.join(root, "src/components/layout/app-shell.tsx"), "utf8");

  const canvasBefore = css.match(/\.app-canvas::before\s*\{[^}]+\}/)?.[0] ?? "";
  const canvasAfter = css.match(/\.app-canvas::after\s*\{[^}]+\}/)?.[0] ?? "";
  const ambientBlobs = css.match(/--vos-ambient-blobs:[\s\S]*?;/)?.[0] ?? "";

  test("shell utilise app-canvas pour le fond", () => {
    assert.match(shell, /className="app-canvas/);
  });

  test("expose une wash multi-blobs floutée sans dégradé linéaire", () => {
    assert.match(css, /--vos-ambient-blobs:/);
    assert.match(css, /--vos-ambient-blur:/);
    assert.match(canvasBefore, /filter:\s*blur\(var\(--vos-ambient-blur\)\)/);
    assert.match(canvasBefore, /background-image:\s*var\(--vos-ambient-blobs\)/);
    assert.doesNotMatch(canvasBefore, /linear-gradient/);
    assert.doesNotMatch(ambientBlobs, /linear-gradient/);
    assert.doesNotMatch(canvasAfter, /linear-gradient/);
  });

  test("reste dans la famille bleu nuit / argent / blanc (pas d’électrique en fond)", () => {
    const radialCount = (ambientBlobs.match(/radial-gradient/g) ?? []).length;
    assert.ok(radialCount >= 6, `attendu ≥6 radials, trouvé ${radialCount}`);
    assert.doesNotMatch(ambientBlobs, /#204ce8/i);
    assert.doesNotMatch(ambientBlobs, /204\s*76\s*232/);
    assert.match(ambientBlobs, /251 253 255|216 229 244|36 62 102|124 155 190/);
  });

  test("conserve les panneaux verre opaques pour la lisibilité", () => {
    assert.match(css, /--glass-bg-solid:\s*rgb\(249 251 255 \/ 0\.92\)/);
    assert.match(css, /\.glass-card[\s\S]*backdrop-filter:\s*var\(--glass-blur\)/);
  });
});
