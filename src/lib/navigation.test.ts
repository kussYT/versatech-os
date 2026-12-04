import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { navSections, secondaryNavSections } from "@/lib/navigation";

describe("navigation principale", () => {
  test("/github est dans navSections, hors de « Plus »", () => {
    const main = navSections.flatMap((section) => section.items.map((item) => item.href));
    const secondary = secondaryNavSections.flatMap((section) =>
      section.items.map((item) => item.href),
    );
    assert.ok(main.includes("/github"));
    assert.ok(!secondary.includes("/github"));
  });

  test("aucune route en double entre sections", () => {
    const all = [...navSections, ...secondaryNavSections].flatMap((section) =>
      section.items.map((item) => item.href),
    );
    assert.equal(new Set(all).size, all.length);
  });
});
