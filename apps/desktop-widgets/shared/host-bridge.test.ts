import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  BRIDGE_TYPES,
  announceReady,
  announceSize,
  getWebViewBridge,
  onHostRefresh,
  parseHostReply,
  requestHostCockpit,
  type WebViewBridge,
} from "./host-bridge";
import { FIXTURE_COCKPIT } from "./fixtures";

type Listener = (event: { data: unknown }) => void;

function fakeBridge() {
  const listeners = new Set<Listener>();
  const posted: unknown[] = [];
  const bridge: WebViewBridge = {
    postMessage: (message) => void posted.push(message),
    addEventListener: (_type, listener) => void listeners.add(listener),
    removeEventListener: (_type, listener) => void listeners.delete(listener),
  };
  const emit = (data: unknown) => listeners.forEach((listener) => listener({ data }));
  return { bridge, posted, emit, listenerCount: () => listeners.size };
}

describe("parseHostReply", () => {
  test("ok : valide l'enveloppe du cockpit avec le même parseur que la PWA", () => {
    const reply = parseHostReply({
      type: BRIDGE_TYPES.result,
      id: 3,
      outcome: "ok",
      bodyText: JSON.stringify({ ok: true, data: FIXTURE_COCKPIT }),
      tokenExpiresAt: "2027-01-31T00:00:00.000Z",
    });
    assert.equal(reply?.id, 3);
    assert.equal(reply?.result.kind, "ok");
    assert.equal(reply?.tokenExpiresAt, "2027-01-31T00:00:00.000Z");
  });

  test("ok avec un corps invalide ou inexploitable : réponse serveur invalide, jamais de plantage", () => {
    for (const bodyText of ["not json", "{}", JSON.stringify({ ok: false }), undefined, 12]) {
      const reply = parseHostReply({ type: BRIDGE_TYPES.result, id: 1, outcome: "ok", bodyText });
      assert.deepEqual(reply?.result, { kind: "server" });
    }
  });

  test("statuts sans corps : transmis tels quels, le corps est ignoré", () => {
    for (const outcome of ["unauthorized", "forbidden", "not_found", "network", "server", "not_configured"] as const) {
      const reply = parseHostReply({ type: BRIDGE_TYPES.result, id: 2, outcome, bodyText: "secret?" });
      assert.deepEqual(reply?.result, { kind: outcome });
    }
  });

  test("messages étrangers ou mal formés ignorés", () => {
    assert.equal(parseHostReply(null), null);
    assert.equal(parseHostReply("cockpit.result"), null);
    assert.equal(parseHostReply({ type: "autre", id: 1, outcome: "ok" }), null);
    assert.equal(parseHostReply({ type: BRIDGE_TYPES.result, id: "1", outcome: "ok" }), null);
    assert.equal(parseHostReply({ type: BRIDGE_TYPES.result, id: 1.5, outcome: "ok" }), null);
    assert.equal(parseHostReply({ type: BRIDGE_TYPES.result, id: 1, outcome: "inconnu" }), null);
  });

  test("expiration invalide : ignorée", () => {
    const reply = parseHostReply({ type: BRIDGE_TYPES.result, id: 1, outcome: "network", tokenExpiresAt: "demain" });
    assert.equal(reply?.tokenExpiresAt, null);
  });
});

describe("getWebViewBridge", () => {
  test("absent dans un navigateur ordinaire", () => {
    assert.equal(getWebViewBridge({}), null);
    assert.equal(getWebViewBridge({ chrome: {} }), null);
    assert.equal(getWebViewBridge({ chrome: { webview: { postMessage() {} } } }), null);
    assert.equal(getWebViewBridge(null), null);
  });

  test("présent quand WebView2 expose chrome.webview", () => {
    const { bridge } = fakeBridge();
    assert.equal(getWebViewBridge({ chrome: { webview: bridge } }), bridge);
  });
});

describe("messages vers la fenêtre native", () => {
  test("ready et size ne contiennent que des types connus", () => {
    const { bridge, posted } = fakeBridge();
    announceReady(bridge);
    announceSize(bridge, "large");
    announceSize(bridge, "énorme" as never);
    assert.deepEqual(posted, [
      { type: "ready" },
      { type: "size", size: "large" },
      { type: "size", size: "medium" },
    ]);
  });
});

describe("onHostRefresh", () => {
  test("réagit au seul message refresh et sait se désabonner", () => {
    const { bridge, emit, listenerCount } = fakeBridge();
    let calls = 0;
    const stop = onHostRefresh(bridge, () => calls++);
    emit({ type: "cockpit.result", id: 1, outcome: "ok" });
    emit("refresh");
    assert.equal(calls, 0);
    emit({ type: BRIDGE_TYPES.refresh });
    assert.equal(calls, 1);
    stop();
    emit({ type: BRIDGE_TYPES.refresh });
    assert.equal(calls, 1);
    assert.equal(listenerCount(), 0);
  });
});

describe("requestHostCockpit", () => {
  test("envoie une demande identifiée et résout sur la réponse de même identifiant", async () => {
    const { bridge, posted, emit, listenerCount } = fakeBridge();
    const pending = requestHostCockpit(bridge, { nextId: () => 7 });
    assert.deepEqual(posted, [{ type: "cockpit.fetch", id: 7 }]);

    emit({ type: BRIDGE_TYPES.result, id: 6, outcome: "unauthorized" });
    emit({ type: BRIDGE_TYPES.result, id: 7, outcome: "forbidden", tokenExpiresAt: "2027-02-01T00:00:00Z" });
    const { result, tokenExpiresAt } = await pending;
    assert.deepEqual(result, { kind: "forbidden" });
    assert.equal(tokenExpiresAt, "2027-02-01T00:00:00Z");
    assert.equal(listenerCount(), 0);
  });

  test("sans réponse dans le délai : network, sans écouteur résiduel", async () => {
    const { bridge, listenerCount } = fakeBridge();
    const { result } = await requestHostCockpit(bridge, { timeoutMs: 10, nextId: () => 1 });
    assert.deepEqual(result, { kind: "network" });
    assert.equal(listenerCount(), 0);
  });

  test("abandon : network immédiat et aucune demande envoyée si déjà abandonné", async () => {
    const { bridge, posted } = fakeBridge();
    const controller = new AbortController();
    controller.abort();
    const { result } = await requestHostCockpit(bridge, { signal: controller.signal, nextId: () => 1 });
    assert.deepEqual(result, { kind: "network" });
    assert.deepEqual(posted, []);
  });
});
