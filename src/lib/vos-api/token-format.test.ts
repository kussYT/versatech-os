import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { generateApiToken, hashApiToken, parseAuthorization } from "./token-format";

describe("jeton API opaque", () => {
  test("l'empreinte n'est pas le secret et reste stable", () => {
    const token = generateApiToken();
    const hash = hashApiToken(token);
    assert.notEqual(hash, token);
    assert.equal(hash, hashApiToken(token));
    assert.equal(hash.length, 64);
    assert.equal(token.startsWith("vos_"), true);
    assert.equal(JSON.stringify({ hash }).includes(token), false);
  });

  test("refuse un Authorization mal formé", () => {
    assert.equal(parseAuthorization("").ok, false);
    assert.equal(parseAuthorization("Basic vos_abc").ok, false);
    assert.equal(parseAuthorization("Bearer").ok, false);
    assert.equal(parseAuthorization("Bearer vos_short").ok, false);
    assert.equal(parseAuthorization(`Bearer ${generateApiToken()} extra`).ok, false);
    const token = generateApiToken();
    const parsed = parseAuthorization(`bearer ${token}`);
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.token, token);
    }
  });
});
