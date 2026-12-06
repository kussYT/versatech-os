import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatAnimatedValue,
  parseDisplayValue,
  parseFrenchNumber,
} from "@/lib/motion/parse-display-value";

describe("parseDisplayValue", () => {
  it("keeps placeholders static", () => {
    assert.deepEqual(parseDisplayValue("—"), { kind: "static", text: "—" });
    assert.deepEqual(parseDisplayValue(""), { kind: "static", text: "—" });
  });

  it("parses plain integers", () => {
    assert.deepEqual(parseDisplayValue("12"), { kind: "integer", value: 12 });
    assert.deepEqual(parseDisplayValue("1 234"), { kind: "integer", value: 1234 });
  });

  it("parses fr-FR money without inventing amounts", () => {
    const parsed = parseDisplayValue("1 200,5 €");
    assert.equal(parsed.kind, "money");
    if (parsed.kind === "money") {
      assert.equal(parsed.value, 1200.5);
      assert.equal(parsed.fractionDigits, 1);
    }
  });

  it("parses rates", () => {
    const parsed = parseDisplayValue("12,5 %");
    assert.equal(parsed.kind, "percent");
    if (parsed.kind === "percent") {
      assert.equal(parsed.value, 12.5);
      assert.equal(parsed.fractionDigits, 1);
    }
  });

  it("formats animated money at 0 and 1", () => {
    const parsed = parseDisplayValue("600 €");
    assert.equal(parsed.kind, "money");
    if (parsed.kind !== "money") {
      return;
    }
    assert.match(formatAnimatedValue(parsed, 0), /0/);
    assert.match(formatAnimatedValue(parsed, 1), /600/);
  });
});

describe("parseFrenchNumber", () => {
  it("reads space thousands and comma decimals", () => {
    assert.equal(parseFrenchNumber("1 234,56"), 1234.56);
    assert.equal(parseFrenchNumber("1.234,56"), 1234.56);
  });
});
