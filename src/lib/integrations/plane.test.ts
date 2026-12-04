import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";

import {
  fetchPlaneActiveWorkItems,
  fetchPlaneProjects,
  getPlaneConfig,
  isPlaneConfigured,
} from "./plane";

const ENV_KEYS = [
  "PLANE_API_KEY",
  "PLANE_WORKSPACE_SLUG",
  "PLANE_API_BASE_URL",
  "PLANE_APP_BASE_URL",
] as const;

const originalFetch = globalThis.fetch;
const originalEnv = new Map(ENV_KEYS.map((key) => [key, process.env[key]]));

type Call = { url: string; headers: Record<string, string> };

function stubFetch(handler: (url: string) => Response) {
  const calls: Call[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, headers: { ...(init?.headers as Record<string, string>) } });
    assert.equal(init?.method, "GET");
    return handler(url);
  }) as typeof fetch;
  return calls;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
  for (const key of ENV_KEYS) {
    delete process.env[key];
  }
  process.env.PLANE_API_KEY = "test-key-not-real";
  process.env.PLANE_WORKSPACE_SLUG = "versatech";
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const key of ENV_KEYS) {
    const value = originalEnv.get(key);
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
});

test("sans clé ou workspace, Plane est non configuré et aucun appel réseau", async () => {
  delete process.env.PLANE_API_KEY;
  const calls = stubFetch(() => json({}));

  assert.equal(isPlaneConfigured(), false);
  const result = await fetchPlaneProjects();
  assert.equal(result.ok, false);
  assert.equal(!result.ok && result.error.code, "unconfigured");
  assert.equal(calls.length, 0);
});

test("une URL de base non HTTPS ou un slug invalide désactive le connecteur", () => {
  process.env.PLANE_API_BASE_URL = "http://plane.example";
  assert.equal(getPlaneConfig(), null);

  delete process.env.PLANE_API_BASE_URL;
  process.env.PLANE_WORKSPACE_SLUG = "../evil";
  assert.equal(getPlaneConfig(), null);
});

test("fetchPlaneProjects envoie X-API-Key en GET et mappe les projets", async () => {
  const calls = stubFetch(() =>
    json({
      results: [{ id: "p1", name: "Versatech OS", identifier: "VTOS" }],
      next_page_results: false,
    }),
  );

  const result = await fetchPlaneProjects();

  assert.ok(result.ok);
  assert.equal(result.data[0]?.identifier, "VTOS");
  assert.equal(calls.length, 1);
  assert.match(
    calls[0].url,
    /^https:\/\/api\.plane\.so\/api\/v1\/workspaces\/versatech\/projects\/\?per_page=100$/,
  );
  assert.equal(calls[0].headers["X-API-Key"], "test-key-not-real");
});

test("fetchPlaneActiveWorkItems pagine, résout les états et exclut Done/Cancelled", async () => {
  const calls = stubFetch((url) => {
    if (url.includes("/states/")) {
      return json({
        results: [
          { id: "s1", name: "In Review", group: "started" },
          { id: "s2", name: "Done", group: "completed" },
        ],
        next_page_results: false,
      });
    }
    if (url.includes("/work-items/") && !url.includes("cursor=")) {
      return json({
        results: [
          { id: "w1", sequence_id: 7, name: "Connecteur", priority: "high", state: "s1" },
        ],
        next_page_results: true,
        next_cursor: "100:1:0",
      });
    }
    if (url.includes("/work-items/")) {
      return json({
        results: [{ id: "w2", sequence_id: 3, name: "Fini", state: "s2" }],
        next_page_results: false,
      });
    }
    return json({
      results: [{ id: "p1", name: "Versatech OS", identifier: "VTOS" }],
      next_page_results: false,
    });
  });

  const result = await fetchPlaneActiveWorkItems();

  assert.ok(result.ok);
  assert.deepEqual(
    result.data.map((item) => [item.key, item.status, item.priority]),
    [["VTOS-7", "In Review", "high"]],
  );
  assert.equal(result.data[0]?.url, "https://app.plane.so/versatech/browse/VTOS-7/");
  assert.ok(calls.some((call) => call.url.includes("cursor=100%3A1%3A0")));
});

test("fetchPlaneActiveWorkItems signale un projet inconnu", async () => {
  stubFetch(() =>
    json({
      results: [{ id: "p1", name: "Versatech OS", identifier: "VTOS" }],
      next_page_results: false,
    }),
  );

  const result = await fetchPlaneActiveWorkItems({ projectId: "autre" });
  assert.equal(!result.ok && result.error.code, "not_found");
});

test("les statuts HTTP sont convertis en erreurs typées sans fuite de secret", async () => {
  const expectations: Array<[number, string]> = [
    [401, "unauthorized"],
    [403, "forbidden"],
    [404, "not_found"],
    [429, "rate_limited"],
    [500, "unavailable"],
  ];

  for (const [status, code] of expectations) {
    stubFetch(() => json({ detail: "boom" }, status));
    const result = await fetchPlaneProjects();
    assert.equal(!result.ok && result.error.code, code);
    assert.ok(!result.ok && !result.error.message.includes("test-key-not-real"));
  }
});

test("une réponse sans results est rejetée comme invalid_response", async () => {
  stubFetch(() => json({ unexpected: true }));
  const result = await fetchPlaneProjects();
  assert.equal(!result.ok && result.error.code, "invalid_response");
});

test("une erreur réseau devient unavailable", async () => {
  const originalConsoleError = console.error;
  console.error = () => {};
  globalThis.fetch = (async () => {
    throw new Error("network down");
  }) as typeof fetch;

  try {
    const result = await fetchPlaneProjects();
    assert.equal(!result.ok && result.error.code, "unavailable");
  } finally {
    console.error = originalConsoleError;
  }
});
