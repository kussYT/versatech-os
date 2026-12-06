import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { buildFinanceRingSnapshot } from "@/lib/dashboard/finance-ring";

describe("buildFinanceRingSnapshot", () => {
  test("calcule le ratio encaissé/signé quand les deux montants existent", () => {
    const snap = buildFinanceRingSnapshot({
      collected: "2500.00",
      signed: "10000.00",
      signedUncollected: "7500.00",
    });
    assert.equal(snap.progress, 0.25);
    assert.equal(snap.collectedCents, BigInt(250000));
    assert.equal(snap.signedCents, BigInt(1000000));
    assert.equal(snap.remainingCents, BigInt(750000));
  });

  test("plafonne à 100 % si encaissé dépasse signé", () => {
    const snap = buildFinanceRingSnapshot({
      collected: "12000",
      signed: "10000",
      signedUncollected: "0",
    });
    assert.equal(snap.progress, 1);
  });

  test("état vide honnête si signé = 0 (Absent ≠ zéro)", () => {
    const snap = buildFinanceRingSnapshot({
      collected: "0",
      signed: "0",
      signedUncollected: "0",
    });
    assert.equal(snap.progress, null);
    assert.equal(snap.signedCents, BigInt(0));
  });

  test("état vide si signé manquant / non parsable", () => {
    const snap = buildFinanceRingSnapshot({
      collected: "100",
      signed: "",
      signedUncollected: "100",
    });
    assert.equal(snap.progress, null);
  });

  test("0 % réel quand signé > 0 et encaissé = 0", () => {
    const snap = buildFinanceRingSnapshot({
      collected: "0.00",
      signed: "5000.00",
      signedUncollected: "5000.00",
    });
    assert.equal(snap.progress, 0);
  });
});
