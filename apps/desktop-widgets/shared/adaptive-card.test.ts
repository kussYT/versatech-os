import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";
import { buildAdaptiveCard } from "./adaptive-card";
import { FIXTURE_BASE_URL, FIXTURE_COCKPIT } from "./fixtures";
import { buildGlassSampleCards, buildSampleCards, SAMPLE_NOW_MS, serializeSample } from "./samples";
import { applyResult, initialState } from "./state";
import { buildWidgetView } from "./view-model";

const cardsDir = path.resolve(__dirname, "../cards");

function visit(node: unknown, fn: (element: Record<string, unknown>) => void) {
  if (Array.isArray(node)) {
    node.forEach((child) => visit(child, fn));
    return;
  }
  if (typeof node === "object" && node !== null) {
    fn(node as Record<string, unknown>);
    Object.values(node).forEach((child) => visit(child, fn));
  }
}

describe("cartes d'exemple", () => {
  const samples = buildSampleCards();

  test("couvre trois formats pour six états", () => {
    assert.equal(Object.keys(samples).length, 18);
  });

  test("les fichiers committed sont à jour (npm run widgets:cards)", () => {
    const committed = readdirSync(cardsDir).filter((name) => name.endsWith(".json")).sort();
    assert.deepEqual(committed, Object.keys(samples).sort());
    for (const [name, card] of Object.entries(samples)) {
      assert.equal(readFileSync(path.join(cardsDir, name), "utf8"), serializeSample(card), name);
    }
  });

  test("les cartes glass committed sont à jour et ont une image de fond HTTPS sur l'instance", () => {
    const glass = buildGlassSampleCards();
    assert.equal(Object.keys(glass).length, 3);
    for (const [name, card] of Object.entries(glass)) {
      assert.equal(readFileSync(path.join(cardsDir, "glass", name), "utf8"), serializeSample(card), name);
      const value = card as { backgroundImage?: { url: string; fillMode: string } };
      assert.equal(value.backgroundImage?.url, `${FIXTURE_BASE_URL}/widget/glass-bg.png`, name);
    }
    for (const [name, card] of Object.entries(samples)) {
      assert.equal((card as { backgroundImage?: unknown }).backgroundImage, undefined, name);
    }
  });

  test("les lignes et compteurs portent le style glass (conteneur emphasis arrondi)", () => {
    for (const [name, card] of Object.entries(samples)) {
      if (!name.startsWith("ok.")) continue;
      let styled = 0;
      visit(card, (element) => {
        if (element.style === "emphasis") {
          styled += 1;
          assert.equal(element.roundedCorners, true, name);
        }
      });
      assert.ok(styled >= 2, name);
    }
  });

  test("structure Adaptive Card valide : type, version, corps, actions connues", () => {
    const allowed = new Set(["Action.OpenUrl", "Action.Execute"]);
    for (const [name, card] of Object.entries(samples)) {
      const value = card as { type: string; version: string; body: unknown[] };
      assert.equal(value.type, "AdaptiveCard", name);
      assert.equal(value.version, "1.5", name);
      assert.ok(value.body.length > 0, name);
      visit(card, (element) => {
        if (typeof element.type === "string" && element.type.startsWith("Action.")) {
          assert.ok(allowed.has(element.type), `${name}: ${element.type}`);
        }
        if (element.type === "TextBlock") assert.equal(typeof element.text, "string", name);
        if (element.type === "Action.OpenUrl") assert.match(String(element.url), /^https:\/\//, name);
      });
    }
  });

  test("le mode Execute remplace OpenUrl par un verbe `open` avec l'URL en donnée", () => {
    const view = buildWidgetView(applyResult(initialState(true), { kind: "ok", data: FIXTURE_COCKPIT }, SAMPLE_NOW_MS), {
      size: "large",
      mode: "token",
      nowMs: SAMPLE_NOW_MS,
    });
    const card = buildAdaptiveCard(view, "large", { baseUrl: FIXTURE_BASE_URL, linkMode: "execute" });
    let opens = 0;
    let refreshes = 0;
    visit(card, (element) => {
      assert.notEqual(element.type, "Action.OpenUrl");
      if (element.type === "Action.Execute" && element.verb === "open") {
        opens += 1;
        assert.match(String((element.data as { url: string }).url), /^https:\/\/os\.example\.test\//);
      }
      if (element.type === "Action.Execute" && element.verb === "refresh") refreshes += 1;
    });
    assert.ok(opens > 3);
    assert.equal(refreshes, 1);
  });

  test("« Actualiser » n'existe que sur Large", () => {
    for (const [name, card] of Object.entries(samples)) {
      let refresh = 0;
      visit(card, (element) => {
        if (element.verb === "refresh") refresh += 1;
      });
      const isLarge = name.endsWith(".large.json");
      const interactive = !name.startsWith("non-configure");
      assert.equal(refresh, isLarge && interactive ? 1 : 0, name);
    }
  });
});
