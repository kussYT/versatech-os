import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { describe, it } from "node:test";
import { SSL_ALERT_DAYS } from "./evaluate";
import {
  errorCodeFromNetworkError,
  isCertificateError,
  nodeTransport,
  TlsVerificationError,
  probeWebsite,
  type Transport,
  type TransportResponse,
} from "./probe";
import type { AddressResolver } from "./ssrf";

const publicResolver: AddressResolver = async () => [{ address: "93.184.216.34", family: 4 }];

function scripted(responses: (TransportResponse | Error)[]) {
  const seen: string[] = [];
  const transport: Transport = async ({ target }) => {
    seen.push(target.url.toString());
    const next = responses.shift();
    if (!next) throw new Error("no scripted response");
    if (next instanceof Error) throw next;
    return next;
  };
  return { transport, seen };
}

const tlsOk = (validTo: string) => ({ authorized: true, authorizationError: null, validTo });

describe("probeWebsite", () => {
  it("UP avec statut, temps de réponse et certificat", async () => {
    const { transport } = scripted([
      { status: 200, location: null, tls: tlsOk("Mar  1 12:00:00 2027 GMT") },
    ]);
    const result = await probeWebsite("https://exemple.fr", { resolve: publicResolver, transport });

    assert.equal(result.availability, "UP");
    assert.equal(result.httpStatus, 200);
    assert.equal(result.sslValid, true);
    assert.equal(result.sslExpiresAt?.toISOString(), "2027-03-01T12:00:00.000Z");
    assert.equal(result.errorCode, null);
    assert.ok(result.responseTimeMs !== null && result.responseTimeMs >= 0);
  });

  it("certificat non vérifiable : aucune requête lue, DOWN + SSL invalide + expiration", async () => {
    const { transport } = scripted([new TlsVerificationError("CERT_HAS_EXPIRED", "Jan  1 00:00:00 2020 GMT")]);
    const result = await probeWebsite("https://exemple.fr", { resolve: publicResolver, transport });
    assert.equal(result.availability, "DOWN");
    assert.equal(result.httpStatus, null);
    assert.equal(result.errorCode, "tls");
    assert.equal(result.sslValid, false);
    assert.equal(result.sslExpiresAt?.toISOString(), "2020-01-01T00:00:00.000Z");
  });

  it("un résultat UNKNOWN (redirection refusée) ne transporte pas le certificat d'un saut précédent", async () => {
    const { transport } = scripted([
      { status: 302, location: "http://127.0.0.1/", tls: tlsOk("Mar  1 12:00:00 2027 GMT") },
    ]);
    const result = await probeWebsite("https://exemple.fr", { resolve: publicResolver, transport });
    assert.equal(result.availability, "UNKNOWN");
    assert.equal(result.sslValid, null);
    assert.equal(result.sslExpiresAt, null);
  });

  it("5xx → DOWN avec statut conservé", async () => {
    const { transport } = scripted([{ status: 503, location: null, tls: null }]);
    const result = await probeWebsite("http://exemple.fr", { resolve: publicResolver, transport });
    assert.equal(result.availability, "DOWN");
    assert.equal(result.httpStatus, 503);
    assert.equal(result.sslValid, null);
  });

  it("suit les redirections, garde le certificat du premier saut HTTPS", async () => {
    const { transport, seen } = scripted([
      { status: 301, location: "https://www.exemple.fr/", tls: null },
      { status: 200, location: null, tls: tlsOk("Mar  1 12:00:00 2027 GMT") },
    ]);
    const result = await probeWebsite("http://exemple.fr", { resolve: publicResolver, transport });
    assert.deepEqual(seen, ["http://exemple.fr/", "https://www.exemple.fr/"]);
    assert.equal(result.httpStatus, 200);
    assert.equal(result.sslValid, true);
  });

  it("limite le nombre de redirections", async () => {
    const loop: TransportResponse = { status: 302, location: "https://exemple.fr/", tls: null };
    const { transport, seen } = scripted([loop, loop, loop, loop, loop]);
    const result = await probeWebsite("https://exemple.fr", { resolve: publicResolver, transport, maxRedirects: 3 });
    assert.equal(result.availability, "DOWN");
    assert.equal(result.errorCode, "too_many_redirects");
    assert.equal(seen.length, 4);
  });

  it("refuse une redirection vers une cible interne (SSRF par redirection)", async () => {
    for (const location of [
      "http://169.254.169.254/latest/meta-data",
      "http://localhost:6379/",
      "http://10.0.0.1/",
      "file:///etc/passwd",
    ]) {
      const { transport, seen } = scripted([{ status: 302, location, tls: null }]);
      const result = await probeWebsite("https://exemple.fr", { resolve: publicResolver, transport });
      assert.equal(result.availability, "UNKNOWN", location);
      assert.equal(result.errorCode, "blocked_url", location);
      assert.equal(seen.length, 1, location);
    }
  });

  it("n'ouvre aucune connexion pour une URL interdite ou une résolution privée", async () => {
    let calls = 0;
    const transport: Transport = async () => {
      calls += 1;
      return { status: 200, location: null, tls: null };
    };
    const local = await probeWebsite("http://127.0.0.1:8080", { resolve: publicResolver, transport });
    assert.equal(local.errorCode, "blocked_url");
    const rebind = await probeWebsite("https://exemple.fr", {
      resolve: async () => [{ address: "192.168.1.10", family: 4 }],
      transport,
    });
    assert.equal(rebind.availability, "UNKNOWN");
    assert.equal(rebind.errorCode, "blocked_url");
    assert.equal(calls, 0);
  });

  it("erreurs réseau : timeout, DNS, connexion → DOWN ; panne DNS locale → UNKNOWN", async () => {
    const timeout = scripted([Object.assign(new Error("t"), { code: "ETIMEDOUT" })]);
    assert.equal(
      (await probeWebsite("https://exemple.fr", { resolve: publicResolver, transport: timeout.transport })).errorCode,
      "timeout",
    );

    const refused = scripted([Object.assign(new Error("r"), { code: "ECONNREFUSED" })]);
    const refusedResult = await probeWebsite("https://exemple.fr", {
      resolve: publicResolver,
      transport: refused.transport,
    });
    assert.equal(refusedResult.availability, "DOWN");
    assert.equal(refusedResult.errorCode, "connection");

    const nx = await probeWebsite("https://exemple.fr", {
      resolve: async () => {
        throw Object.assign(new Error("nx"), { code: "ENOTFOUND" });
      },
    });
    assert.equal(nx.availability, "DOWN");
    assert.equal(nx.errorCode, "dns");

    const again = await probeWebsite("https://exemple.fr", {
      resolve: async () => {
        throw Object.assign(new Error("again"), { code: "EAI_AGAIN" });
      },
    });
    assert.equal(again.availability, "UNKNOWN");
    assert.equal(again.errorCode, "dns_unavailable");
  });

  it("délai global : un DNS qui ne répond pas ne bloque pas le worker", async () => {
    const result = await probeWebsite("https://exemple.fr", {
      resolve: () => new Promise(() => undefined),
      timeoutMs: 30,
    });
    assert.equal(result.availability, "DOWN");
    assert.equal(result.errorCode, "timeout");
  });

  it("seuil SSL publié à 14 jours", () => {
    assert.equal(SSL_ALERT_DAYS, 14);
  });
});

describe("errorCodeFromNetworkError", () => {
  it("classe les codes Node usuels", () => {
    assert.equal(errorCodeFromNetworkError({ code: "ETIMEDOUT" }), "timeout");
    assert.equal(errorCodeFromNetworkError({ code: "ENOTFOUND" }), "dns");
    assert.equal(errorCodeFromNetworkError({ code: "ECONNRESET" }), "connection");
    assert.equal(errorCodeFromNetworkError({ code: "CERT_HAS_EXPIRED" }), "tls");
    assert.equal(errorCodeFromNetworkError(new Error("x")), "connection");
  });

  it("reconnaît les erreurs de certificat", () => {
    for (const code of ["CERT_HAS_EXPIRED", "DEPTH_ZERO_SELF_SIGNED_CERT", "ERR_TLS_CERT_ALTNAME_INVALID", "UNABLE_TO_VERIFY_LEAF_SIGNATURE"]) {
      assert.equal(isCertificateError(code), true, code);
    }
    for (const code of ["ECONNRESET", "ETIMEDOUT", "ENOTFOUND", "ERR_SSL_SSLV3_ALERT_HANDSHAKE_FAILURE", ""]) {
      assert.equal(isCertificateError(code), false, code);
    }
  });
});

describe("nodeTransport (serveur local, hors garde)", () => {
  async function withServer(
    handler: http.RequestListener,
    run: (port: number) => Promise<void>,
  ) {
    const server = http.createServer(handler);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      await run((server.address() as AddressInfo).port);
    } finally {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  }

  const target = (port: number, path = "/") => {
    const url = new URL(`http://exemple.fr:${port}${path}`);
    return { url, protocol: "http:" as const, hostname: "exemple.fr", port, path };
  };

  it("épingle l'adresse validée, n'envoie ni cookie ni identifiant, lit statut et Location", async () => {
    let received: http.IncomingHttpHeaders = {};
    await withServer(
      (request, response) => {
        received = request.headers;
        response.statusCode = 302;
        response.setHeader("Location", "/ailleurs");
        response.end("corps ignoré");
      },
      async (port) => {
        const response = await nodeTransport({
          target: target(port),
          address: { address: "127.0.0.1", family: 4 },
          timeoutMs: 2_000,
        });
        assert.equal(response.status, 302);
        assert.equal(response.location, "/ailleurs");
        assert.equal(response.tls, null);
        assert.equal(received.host, `exemple.fr:${port}`);
        assert.match(String(received["user-agent"]), /VersaTechOS-Monitor/);
        assert.equal(received.cookie, undefined);
        assert.equal(received.authorization, undefined);
      },
    );
  });

  it("coupe une réponse trop lente", async () => {
    await withServer(
      () => undefined,
      async (port) => {
        await assert.rejects(
          nodeTransport({
            target: target(port),
            address: { address: "127.0.0.1", family: 4 },
            timeoutMs: 50,
          }),
          (error: NodeJS.ErrnoException) => error.code === "ETIMEDOUT",
        );
      },
    );
  });
});
