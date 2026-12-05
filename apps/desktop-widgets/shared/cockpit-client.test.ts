import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { fetchCockpit, parseCockpitEnvelope } from "./cockpit-client";
import { FIXTURE_COCKPIT } from "./fixtures";

const FAKE_BEARER = "vos_fake_value_for_tests_0123456789";

function envelope(data: unknown = FIXTURE_COCKPIT) {
  return { ok: true, data };
}

type Call = { url: string; init: RequestInit };

function fakeFetch(respond: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    const call = { url: String(input), init: init ?? {} };
    calls.push(call);
    return respond(call);
  }) as typeof fetch;
  return { impl, calls };
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("parseCockpitEnvelope", () => {
  test("accepte une réponse complète et ne garde que les champs utilisés", () => {
    const parsed = parseCockpitEnvelope(
      envelope({ ...FIXTURE_COCKPIT, plane: { state: "ok", total: 2, items: [{ key: "VTOS-1", title: "interne", url: "x" }] } }),
    );
    assert.ok(parsed);
    assert.deepEqual(parsed.plane, { state: "ok", total: 2 });
    assert.equal(parsed.tasks.items.length, 7);
  });

  test("tolère Plane / GitHub / sites / storage / host absents", () => {
    const { plane, github, siteAlerts, sites, storage, host, ...rest } = FIXTURE_COCKPIT;
    void plane;
    void github;
    void siteAlerts;
    void sites;
    void storage;
    void host;
    const parsed = parseCockpitEnvelope(envelope(rest));
    assert.ok(parsed);
    assert.equal(parsed.plane.state, "unconfigured");
    assert.equal(parsed.siteAlerts.total, 0);
    assert.equal(parsed.sites.total, 0);
    assert.equal(parsed.storage, null);
    assert.equal(parsed.host.memory, null);
    assert.equal(parsed.host.load, null);
  });

  test("parse sites, storage et host du HUD", () => {
    const parsed = parseCockpitEnvelope(envelope(FIXTURE_COCKPIT));
    assert.ok(parsed);
    assert.equal(parsed.sites.up, 3);
    assert.equal(parsed.storage?.freeGiB, 18.4);
    assert.equal(parsed.host.memory?.usedRatio, 0.63);
    assert.equal(parsed.host.load?.cores, 2);
  });

  test("rejette une enveloppe d'erreur, un corps illisible ou une section requise absente", () => {
    assert.equal(parseCockpitEnvelope({ ok: false, code: "AUTH_REQUIRED" }), null);
    assert.equal(parseCockpitEnvelope(null), null);
    assert.equal(parseCockpitEnvelope("x"), null);
    assert.equal(parseCockpitEnvelope(envelope({ ...FIXTURE_COCKPIT, tasks: undefined })), null);
    assert.equal(parseCockpitEnvelope(envelope({ ...FIXTURE_COCKPIT, civilDate: undefined })), null);
  });

  test("écarte une tâche dont le timing est inconnu", () => {
    const parsed = parseCockpitEnvelope(
      envelope({
        ...FIXTURE_COCKPIT,
        tasks: { total: 2, items: [{ ...FIXTURE_COCKPIT.tasks.items[0], timing: "bientot" }, FIXTURE_COCKPIT.tasks.items[1]] },
      }),
    );
    assert.equal(parsed?.tasks.items.length, 1);
  });
});

describe("fetchCockpit : mode session (PWA)", () => {
  test("appelle l'URL relative avec le cookie et sans en-tête Authorization", async () => {
    const { impl, calls } = fakeFetch(() => json(envelope()));
    const result = await fetchCockpit({ fetchImpl: impl });
    assert.equal(result.kind, "ok");
    assert.equal(calls[0].url, "/api/v1/cockpit");
    assert.equal(calls[0].init.credentials, "same-origin");
    assert.equal(calls[0].init.method, "GET");
    assert.equal("Authorization" in (calls[0].init.headers as Record<string, string>), false);
  });
});

describe("fetchCockpit : mode jeton", () => {
  test("envoie le Bearer vers l'origine configurée, sans cookie ni redirection", async () => {
    const { impl, calls } = fakeFetch(() => json(envelope()));
    const result = await fetchCockpit({ baseUrl: "https://os.example.test/", token: FAKE_BEARER, fetchImpl: impl });
    assert.equal(result.kind, "ok");
    assert.equal(calls[0].url, "https://os.example.test/api/v1/cockpit");
    assert.equal((calls[0].init.headers as Record<string, string>).Authorization, `Bearer ${FAKE_BEARER}`);
    assert.equal(calls[0].init.credentials, "omit");
    assert.equal(calls[0].init.redirect, "error");
    assert.equal(calls[0].init.cache, "no-store");
  });

  test("refuse d'envoyer un jeton sans adresse valide, sans appeler le réseau", async () => {
    const { impl, calls } = fakeFetch(() => json(envelope()));
    assert.deepEqual(await fetchCockpit({ token: FAKE_BEARER, fetchImpl: impl }), { kind: "not_configured" });
    assert.deepEqual(
      await fetchCockpit({ baseUrl: "http://os.example.test", token: FAKE_BEARER, fetchImpl: impl }),
      { kind: "not_configured" },
    );
    assert.equal(calls.length, 0);
  });

  test("le résultat ne contient jamais le jeton", async () => {
    for (const status of [200, 401, 403, 404, 500]) {
      const { impl } = fakeFetch(() => json({ ok: false, message: FAKE_BEARER }, status));
      const result = await fetchCockpit({ baseUrl: "https://os.example.test", token: FAKE_BEARER, fetchImpl: impl });
      assert.equal(JSON.stringify(result).includes(FAKE_BEARER), false, String(status));
    }
  });
});

describe("fetchCockpit : classement des réponses", () => {
  const cases: Array<[number, string]> = [
    [401, "unauthorized"],
    [403, "forbidden"],
    [404, "not_found"],
    [500, "server"],
    [502, "server"],
  ];
  for (const [status, kind] of cases) {
    test(`HTTP ${status} -> ${kind}`, async () => {
      const { impl } = fakeFetch(() => json({ ok: false, code: "X", message: "détail interne" }, status));
      assert.deepEqual(await fetchCockpit({ fetchImpl: impl }), { kind });
    });
  }

  test("corps illisible ou forme inattendue -> server", async () => {
    assert.deepEqual(
      await fetchCockpit({ fetchImpl: fakeFetch(() => new Response("<html>", { status: 200 })).impl }),
      { kind: "server" },
    );
    assert.deepEqual(await fetchCockpit({ fetchImpl: fakeFetch(() => json({ ok: true, data: {} })).impl }), { kind: "server" });
  });

  test("erreur réseau -> network", async () => {
    const impl = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    assert.deepEqual(await fetchCockpit({ fetchImpl: impl }), { kind: "network" });
  });

  test("délai dépassé -> network", async () => {
    const impl = ((_: unknown, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      })) as typeof fetch;
    assert.deepEqual(await fetchCockpit({ fetchImpl: impl, timeoutMs: 20 }), { kind: "network" });
  });
});
