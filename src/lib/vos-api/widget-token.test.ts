import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  API_TOKEN_MAX_DAYS,
  API_TOKEN_MAX_PROJECTS,
  COCKPIT_WIDGET_OPERATION,
  WIDGET_TOKEN_DEFAULT_DAYS,
  parseWidgetTokenRequest,
  resolveAllProjectsScope,
  widgetTokenExpiry,
} from "./widget-token";

const base = { days: 60, scope: "all", projectIds: [] } as const;

test("durée par défaut 60 jours, plafond 90 (ADR-015)", () => {
  assert.equal(WIDGET_TOKEN_DEFAULT_DAYS, 60);
  assert.equal(API_TOKEN_MAX_DAYS, 90);
  assert.equal(COCKPIT_WIDGET_OPERATION, "cockpit.read");
});

test("widgetTokenExpiry ajoute des jours exacts et ne dépasse pas 90 jours", () => {
  const now = new Date("2026-12-04T10:00:00.000Z");
  assert.equal(widgetTokenExpiry(now, 60).toISOString(), "2027-02-02T10:00:00.000Z");
  const lifetime = widgetTokenExpiry(now, API_TOKEN_MAX_DAYS).getTime() - now.getTime();
  assert.equal(lifetime, 90 * 24 * 60 * 60 * 1000);
});

test("parseWidgetTokenRequest : durée entière entre 1 et 90", () => {
  assert.equal(parseWidgetTokenRequest({ ...base, days: 90 }).ok, true);
  assert.equal(parseWidgetTokenRequest({ ...base, days: 1 }).ok, true);
  for (const days of [0, -1, 91, 60.5, Number.NaN, Number.POSITIVE_INFINITY, "60", null, undefined]) {
    assert.equal(parseWidgetTokenRequest({ ...base, days }).ok, false, String(days));
  }
});

test("parseWidgetTokenRequest : périmètre", () => {
  const all = parseWidgetTokenRequest({ ...base, projectIds: ["ignoré"] });
  assert.equal(all.ok && all.value.projectIds.length, 0);

  const picked = parseWidgetTokenRequest({
    ...base,
    scope: "selection",
    projectIds: [" a ", "a", "b", ""],
  });
  assert.deepEqual(picked.ok && picked.value.projectIds, ["a", "b"]);

  assert.equal(parseWidgetTokenRequest({ ...base, scope: "selection", projectIds: [] }).ok, false);
  assert.equal(parseWidgetTokenRequest({ ...base, scope: "selection", projectIds: [1] }).ok, false);
  assert.equal(parseWidgetTokenRequest({ ...base, scope: "selection" }).ok, false);
  assert.equal(parseWidgetTokenRequest({ ...base, scope: "everything" }).ok, false);
  const tooMany = Array.from({ length: API_TOKEN_MAX_PROJECTS + 1 }, (_, index) => `p${index}`);
  assert.equal(parseWidgetTokenRequest({ ...base, scope: "selection", projectIds: tooMany }).ok, false);
});

test("parseWidgetTokenRequest : libellé et rotation", () => {
  const ok = parseWidgetTokenRequest({ ...base, label: "  PC bureau ", revokePrevious: true });
  assert.ok(ok.ok);
  assert.equal(ok.value.label, "PC bureau");
  assert.equal(ok.value.revokePrevious, true);

  const blank = parseWidgetTokenRequest({ ...base, label: "   " });
  assert.ok(blank.ok);
  assert.equal(blank.value.label, null);
  assert.equal(blank.value.revokePrevious, false);

  assert.equal(parseWidgetTokenRequest({ ...base, label: "x".repeat(81) }).ok, false);
  assert.equal(parseWidgetTokenRequest({ ...base, label: 3 }).ok, false);
  assert.equal(parseWidgetTokenRequest(null).ok, false);
  assert.equal(parseWidgetTokenRequest("x").ok, false);
});

test("resolveAllProjectsScope : liste explicite, jamais vide, plafonnée", () => {
  assert.deepEqual(resolveAllProjectsScope(["a", "b"]), { ok: true, projectIds: ["a", "b"] });
  assert.equal(resolveAllProjectsScope([]).ok, false);
  const many = Array.from({ length: API_TOKEN_MAX_PROJECTS + 1 }, (_, index) => `p${index}`);
  assert.equal(resolveAllProjectsScope(many).ok, false);
  assert.equal(resolveAllProjectsScope(many.slice(0, API_TOKEN_MAX_PROJECTS)).ok, true);
});

test("les actions de jeton ne journalisent jamais le secret", () => {
  const source = readFileSync("src/actions/api-tokens.ts", "utf8");
  assert.doesNotMatch(source, /console\./);
  for (const call of source.matchAll(/logServerError\(([^)]*)\)/g)) {
    assert.match(call[1] ?? "", /^"[a-z.-]+", error$/);
  }
});

test("l'écran du jeton ne stocke ni ne place le secret dans l'URL ou le navigateur", () => {
  const source = readFileSync("src/components/settings/widget-token-card.tsx", "utf8");
  assert.doesNotMatch(source, /localStorage|sessionStorage|document\.cookie|console\./);
  assert.doesNotMatch(source, /router\.(push|replace)\(/);
});
