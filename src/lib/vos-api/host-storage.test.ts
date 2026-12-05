import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { readHostStorage, storageFromStatfs } from "./host-storage";

describe("storageFromStatfs", () => {
  test("convertit octets en Gio et calcule usedRatio", () => {
    const gib = 1024 ** 3;
    const result = storageFromStatfs({
      bsize: gib,
      blocks: 100,
      bavail: 40,
    });
    assert.deepEqual(result, { freeGiB: 40, totalGiB: 100, usedRatio: 0.6 });
  });

  test("accepte bigint (Linux) et refuse un volume vide", () => {
    assert.equal(
      storageFromStatfs({ bsize: BigInt(0), blocks: BigInt(10), bavail: BigInt(5) }),
      null,
    );
    const ok = storageFromStatfs({
      bsize: BigInt(4096),
      blocks: BigInt(262144),
      bavail: BigInt(131072),
    });
    assert.ok(ok);
    assert.equal(ok.totalGiB, 1);
    assert.equal(ok.freeGiB, 0.5);
    assert.equal(ok.usedRatio, 0.5);
  });
});

describe("readHostStorage", () => {
  test("lit le volume local ou renvoie null sans lever", async () => {
    const result = await readHostStorage(process.cwd());
    if (result) {
      assert.ok(result.totalGiB > 0);
      assert.ok(result.freeGiB >= 0);
      assert.ok(result.usedRatio >= 0 && result.usedRatio <= 1);
    } else {
      assert.equal(result, null);
    }
  });
});
