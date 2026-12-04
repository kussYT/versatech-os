import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { deepLink, loginPathForWidget, normalizeBaseUrl, projectPath } from "./links";

describe("normalizeBaseUrl", () => {
  test("accepte HTTPS et retire le / final", () => {
    assert.equal(normalizeBaseUrl("https://os.example.test/"), "https://os.example.test");
    assert.equal(normalizeBaseUrl("  https://os.example.test  "), "https://os.example.test");
  });

  test("accepte HTTP seulement en boucle locale", () => {
    assert.equal(normalizeBaseUrl("http://localhost:3000"), "http://localhost:3000");
    assert.equal(normalizeBaseUrl("http://127.0.0.1:3000"), "http://127.0.0.1:3000");
    assert.equal(normalizeBaseUrl("http://os.example.test"), null);
  });

  test("refuse identifiants, requête, fragment, chemin et schémas étrangers", () => {
    for (const value of [
      "https://user:pass@os.example.test",
      "https://os.example.test/?q=x",
      "https://os.example.test/#x",
      "https://os.example.test/app",
      "javascript:alert(1)",
      "versatech-os://today",
      "",
      null,
      undefined,
      "pas une url",
    ]) {
      assert.equal(normalizeBaseUrl(value), null, String(value));
    }
  });
});

describe("deepLink", () => {
  test("préfixe l'origine, ou reste relatif pour la PWA", () => {
    assert.equal(deepLink("https://os.example.test", "/taches"), "https://os.example.test/taches");
    assert.equal(deepLink("", "/taches"), "/taches");
  });

  test("refuse les chemins qui sortent de l'origine", () => {
    for (const path of ["//evil.test", "https://evil.test", "taches", "/\\evil"]) {
      assert.throws(() => deepLink("https://os.example.test", path), Error, path);
    }
  });

  test("encode l'identifiant de projet", () => {
    assert.equal(projectPath("proj_1"), "/projets/proj_1");
    assert.equal(projectPath("a/b?c"), "/projets/a%2Fb%3Fc");
  });

  test("reconnexion PWA revient sur le widget", () => {
    assert.equal(loginPathForWidget(), "/connexion?from=%2Fwidget");
  });
});
