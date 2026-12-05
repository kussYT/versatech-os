import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  loadFromAvg,
  memoryFromBytes,
  readHostLoad,
  readHostMemory,
  readHostMetrics,
  readHostStorage,
  storageFromStatfs,
} from "./host-storage";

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

describe("memoryFromBytes / loadFromAvg", () => {
  test("calcule la RAM utilisée", () => {
    const gib = 1024 ** 3;
    assert.deepEqual(memoryFromBytes(0.4 * gib, gib), {
      freeGiB: 0.4,
      totalGiB: 1,
      usedRatio: 0.6,
    });
    assert.equal(memoryFromBytes(-1, gib), null);
    assert.equal(memoryFromBytes(gib, 0), null);
  });

  test("calibre la charge sur le nombre de cœurs", () => {
    assert.deepEqual(loadFromAvg(0.5, 2), { load1: 0.5, cores: 2, loadRatio: 0.25 });
    assert.deepEqual(loadFromAvg(4, 2), { load1: 4, cores: 2, loadRatio: 1 });
    assert.equal(loadFromAvg(-0.1, 2), null);
    assert.equal(loadFromAvg(0.2, 0), null);
  });
});

describe("readHostStorage / memory / load", () => {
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

  test("lit mémoire et charge sans lever", () => {
    const memory = readHostMemory();
    if (memory) {
      assert.ok(memory.totalGiB > 0);
      assert.ok(memory.usedRatio >= 0 && memory.usedRatio <= 1);
    }
    const load = readHostLoad();
    if (load) {
      assert.ok(load.cores >= 1);
      assert.ok(load.load1 >= 0);
      assert.ok(load.loadRatio >= 0 && load.loadRatio <= 1);
    }
    const host = readHostMetrics();
    assert.ok("memory" in host && "load" in host);
  });
});
