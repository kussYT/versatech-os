import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isPublicIpAddress, parseMonitorUrl, resolvePinnedTarget } from "./ssrf";

describe("isPublicIpAddress", () => {
  it("refuse boucle locale, privé, lien local, CGNAT, métadonnées cloud et réservés", () => {
    for (const address of [
      "127.0.0.1",
      "127.1.2.3",
      "10.0.0.5",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.1.1",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "224.0.0.1",
      "255.255.255.255",
      "198.18.0.1",
      "::1",
      "::",
      "fe80::1",
      "fc00::1",
      "fd12:3456::1",
      "ff02::1",
      "::ffff:127.0.0.1",
      "::ffff:10.0.0.1",
      "64:ff9b::7f00:1",
      "2001:db8::1",
      "not-an-ip",
      "",
    ]) {
      assert.equal(isPublicIpAddress(address), false, address);
    }
  });

  it("accepte des adresses publiques", () => {
    for (const address of ["8.8.8.8", "1.1.1.1", "93.184.216.34", "172.32.0.1", "2606:4700:4700::1111"]) {
      assert.equal(isPublicIpAddress(address), true, address);
    }
  });
});

describe("parseMonitorUrl", () => {
  it("ajoute https:// quand le schéma est absent", () => {
    const parsed = parseMonitorUrl("www.exemple.fr/accueil?x=1");
    assert.ok(parsed.ok);
    assert.equal(parsed.target.protocol, "https:");
    assert.equal(parsed.target.hostname, "www.exemple.fr");
    assert.equal(parsed.target.port, 443);
    assert.equal(parsed.target.path, "/accueil?x=1");
  });

  it("refuse les schémas autres que http(s)", () => {
    for (const raw of ["file:///etc/passwd", "ftp://exemple.fr", "gopher://exemple.fr", "javascript:alert(1)"]) {
      assert.deepEqual(parseMonitorUrl(raw), { ok: false, reason: "unsupported_protocol" }, raw);
    }
  });

  it("refuse identifiants, ports non standards et espaces", () => {
    assert.deepEqual(parseMonitorUrl("https://user:pass@exemple.fr"), {
      ok: false,
      reason: "credentials_not_allowed",
    });
    assert.deepEqual(parseMonitorUrl("https://exemple.fr:6379"), { ok: false, reason: "port_not_allowed" });
    assert.deepEqual(parseMonitorUrl("https://exemple.fr:8080/"), { ok: false, reason: "port_not_allowed" });
    assert.deepEqual(parseMonitorUrl("https://exemple .fr"), { ok: false, reason: "invalid_url" });
    assert.deepEqual(parseMonitorUrl(""), { ok: false, reason: "invalid_url" });
  });

  it("refuse hôtes internes et IP littérales privées, y compris formes obfusquées", () => {
    const refused = [
      "http://localhost",
      "http://LOCALHOST./",
      "http://api.localhost",
      "http://intranet",
      "http://nas.local",
      "http://db.internal",
      "http://routeur.home.arpa",
      "http://127.0.0.1",
      "http://127.1",
      "http://0x7f.0.0.1",
      "http://2130706433",
      "http://017700000001",
      "http://[::1]",
      "http://[::ffff:127.0.0.1]",
      "http://[::ffff:7f00:1]",
      "http://169.254.169.254/latest/meta-data",
      "http://10.1.2.3",
      "http://192.168.0.10",
    ];
    for (const raw of refused) {
      assert.equal(parseMonitorUrl(raw).ok, false, raw);
    }
  });

  it("accepte une IP publique littérale", () => {
    assert.equal(parseMonitorUrl("http://93.184.216.34").ok, true);
  });
});

describe("resolvePinnedTarget", () => {
  const publicResolver = async () => [{ address: "93.184.216.34", family: 4 as const }];

  it("épingle la première adresse résolue", async () => {
    const pinned = await resolvePinnedTarget("https://exemple.fr", publicResolver);
    assert.ok(pinned.ok);
    assert.equal(pinned.address.address, "93.184.216.34");
  });

  it("refuse un nom public qui résout vers une adresse privée (DNS rebinding)", async () => {
    const pinned = await resolvePinnedTarget("https://exemple.fr", async () => [
      { address: "93.184.216.34", family: 4 },
      { address: "10.0.0.7", family: 4 },
    ]);
    assert.deepEqual(pinned, { ok: false, reason: "address_not_allowed" });
  });

  it("refuse sans interroger le DNS quand l'URL est déjà interdite", async () => {
    let calls = 0;
    const pinned = await resolvePinnedTarget("http://localhost", async () => {
      calls += 1;
      return [];
    });
    assert.equal(pinned.ok, false);
    assert.equal(calls, 0);
  });

  it("distingue domaine inexistant et panne DNS temporaire", async () => {
    const missing = await resolvePinnedTarget("https://exemple.fr", async () => {
      throw Object.assign(new Error("nx"), { code: "ENOTFOUND" });
    });
    assert.deepEqual(missing, { ok: false, reason: "dns_failure", dnsTemporary: false });

    const temporary = await resolvePinnedTarget("https://exemple.fr", async () => {
      throw Object.assign(new Error("again"), { code: "EAI_AGAIN" });
    });
    assert.deepEqual(temporary, { ok: false, reason: "dns_failure", dnsTemporary: true });
  });
});
