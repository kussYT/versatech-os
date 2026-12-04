/**
 * Contrôle HTTP/SSL d'un site (VTOS-14). Aucun import Prisma : testable sans base.
 *
 * - une seule requête GET par saut, corps jamais lu, aucun cookie ni identifiant envoyé ;
 * - redirections suivies à la main (max 3), chaque saut repasse par la garde anti-SSRF ;
 * - connexion épinglée sur l'adresse validée ;
 * - certificat toujours vérifié avant d'envoyer la requête HTTP : si la vérification échoue,
 *   aucune requête n'est envoyée ; une poignée de main séparée, sans requête, lit seulement la
 *   date d'expiration pour l'alerte SSL. Le statut HTTP n'est donc jamais lu sur un TLS non vérifié ;
 * - délai global court partagé entre les sauts.
 */

import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import tls, { type TLSSocket } from "node:tls";
import { classifyAvailability, type ProbeResult } from "./evaluate";
import {
  resolvePinnedTarget,
  type AddressResolver,
  type MonitorTarget,
  type PinnedTarget,
  type ResolvedAddress,
} from "./ssrf";

export const MONITOR_TIMEOUT_MS = 8_000;
export const MONITOR_MAX_REDIRECTS = 3;
export const MONITOR_USER_AGENT = "VersaTechOS-Monitor/1.0 (+availability check)";

/** Échec de vérification du certificat (expiré, auto-signé, nom invalide…). */
export class TlsVerificationError extends Error {
  readonly code: string;
  readonly validTo: string | null;

  constructor(code: string, validTo: string | null) {
    super(`TLS certificate verification failed: ${code}`);
    this.name = "TlsVerificationError";
    this.code = code;
    this.validTo = validTo;
  }
}

const CERTIFICATE_ERROR_CODES = new Set([
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "SELF_SIGNED_CERT_IN_CHAIN",
  "ERR_TLS_CERT_ALTNAME_INVALID",
  "HOSTNAME_MISMATCH",
]);

export function isCertificateError(code: string) {
  return (
    CERTIFICATE_ERROR_CODES.has(code) ||
    code.startsWith("CERT_") ||
    code.startsWith("UNABLE_TO_") ||
    code.startsWith("ERR_SSL_")
  );
}

export type TlsObservation = {
  authorized: boolean;
  authorizationError: string | null;
  validTo: string | null;
};

export type TransportRequest = {
  target: MonitorTarget;
  address: ResolvedAddress;
  timeoutMs: number;
};

export type TransportResponse = {
  status: number;
  location: string | null;
  tls: TlsObservation | null;
};

export type Transport = (request: TransportRequest) => Promise<TransportResponse>;

export type ProbeDeps = {
  resolve?: AddressResolver;
  transport?: Transport;
  timeoutMs?: number;
  maxRedirects?: number;
  now?: () => number;
};

export const resolvePublicDns: AddressResolver = async (hostname) => {
  const entries = await dns.promises.lookup(hostname, { all: true, verbatim: true });
  return entries
    .filter((entry) => entry.family === 4 || entry.family === 6)
    .map((entry) => ({ address: entry.address, family: entry.family as 4 | 6 }));
};

function timeoutError() {
  return Object.assign(new Error("Monitoring request timed out"), { code: "ETIMEDOUT" });
}

/** Poignée de main TLS sans requête HTTP : ne sert qu'à lire la date d'expiration du certificat. */
function peekCertificateValidTo(
  target: MonitorTarget,
  address: ResolvedAddress,
  timeoutMs: number,
): Promise<string | null> {
  return new Promise((resolve) => {
    let settled = false;
    const socket = tls.connect({
      host: address.address,
      port: target.port,
      servername: target.hostname,
      rejectUnauthorized: false,
    });
    const done = (value: string | null) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        socket.destroy();
        resolve(value);
      }
    };
    const timer = setTimeout(() => done(null), Math.max(1, timeoutMs));
    socket.once("secureConnect", () => {
      const certificate = socket.getPeerCertificate();
      done(certificate && "valid_to" in certificate ? certificate.valid_to : null);
    });
    socket.once("error", () => done(null));
  });
}

export const nodeTransport: Transport = ({ target, address, timeoutMs }) =>
  new Promise<TransportResponse>((resolve, reject) => {
    const secure = target.protocol === "https:";
    const client = secure ? https : http;
    let settled = false;

    const finish = (action: () => void) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        action();
      }
    };

    const request = client.request({
      method: "GET",
      host: target.hostname,
      port: target.port,
      path: target.path,
      agent: false,
      headers: {
        Host: target.url.host,
        "User-Agent": MONITOR_USER_AGENT,
        Accept: "*/*",
        Connection: "close",
      },
      lookup: (_hostname, options, callback) => {
        const entry = { address: address.address, family: address.family };
        if ((options as { all?: boolean }).all) {
          (callback as unknown as (error: null, addresses: typeof entry[]) => void)(null, [entry]);
        } else {
          callback(null, entry.address, entry.family);
        }
      },
      ...(secure ? { servername: target.hostname, rejectUnauthorized: true } : {}),
    });

    const timer = setTimeout(() => {
      request.destroy(timeoutError());
    }, timeoutMs);

    request.on("response", (response) => {
      const socket = response.socket as TLSSocket | undefined;
      const location = response.headers.location;
      let tls: TlsObservation | null = null;
      if (secure && socket && typeof socket.getPeerCertificate === "function") {
        const certificate = socket.getPeerCertificate();
        const authorizationError = socket.authorizationError;
        tls = {
          authorized: socket.authorized === true,
          authorizationError: authorizationError ? String(authorizationError) : null,
          validTo: certificate && "valid_to" in certificate ? certificate.valid_to : null,
        };
      }
      const status = response.statusCode ?? 0;
      response.destroy();
      finish(() =>
        resolve({ status, location: typeof location === "string" ? location : null, tls }),
      );
    });

    request.on("error", (error) => {
      const code = (error as NodeJS.ErrnoException).code ?? "";
      if (secure && isCertificateError(code)) {
        void peekCertificateValidTo(target, address, Math.min(timeoutMs, 3_000)).then((validTo) =>
          finish(() => reject(new TlsVerificationError(code, validTo))),
        );
        return;
      }
      finish(() => reject(error));
    });
    request.end();
  });

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

function codeOf(error: unknown) {
  return (error as NodeJS.ErrnoException | undefined)?.code ?? "";
}

export function errorCodeFromNetworkError(error: unknown): string {
  const code = codeOf(error);
  if (code === "ETIMEDOUT" || code === "ECONNABORTED" || code === "UND_ERR_CONNECT_TIMEOUT") {
    return "timeout";
  }
  if (code === "ENOTFOUND" || code === "ENODATA") {
    return "dns";
  }
  if (/^(ERR_TLS|ERR_SSL|CERT_|DEPTH_ZERO|SELF_SIGNED|UNABLE_TO_|HOSTNAME_MISMATCH|EPROTO)/.test(code)) {
    return "tls";
  }
  return "connection";
}

function parseValidTo(value: string | null): Date | null {
  if (!value) {
    return null;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function emptyResult(errorCode: string, availability: ProbeResult["availability"], elapsed: number): ProbeResult {
  return {
    httpStatus: null,
    availability,
    sslValid: null,
    sslExpiresAt: null,
    responseTimeMs: elapsed,
    errorCode,
  };
}

/** Un contrôle complet : ne lève jamais, toute issue est un `ProbeResult`. */
export async function probeWebsite(rawUrl: string, deps: ProbeDeps = {}): Promise<ProbeResult> {
  const resolve = deps.resolve ?? resolvePublicDns;
  const transport = deps.transport ?? nodeTransport;
  const timeoutMs = deps.timeoutMs ?? MONITOR_TIMEOUT_MS;
  const maxRedirects = deps.maxRedirects ?? MONITOR_MAX_REDIRECTS;
  const clock = deps.now ?? (() => performance.now());

  const startedAt = clock();
  const elapsed = () => Math.max(0, Math.round(clock() - startedAt));
  let tls: TlsObservation | null = null;
  let current = rawUrl;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const remaining = timeoutMs - (clock() - startedAt);
    if (remaining <= 0) {
      return { ...emptyResult("timeout", "DOWN", elapsed()), ...tlsFields(tls) };
    }

    let pinned: PinnedTarget;
    try {
      pinned = await withDeadline(resolvePinnedTarget(current, resolve), remaining);
    } catch {
      return { ...emptyResult("timeout", "DOWN", elapsed()), ...tlsFields(tls) };
    }

    if (!pinned.ok) {
      if (pinned.reason === "dns_failure") {
        return pinned.dnsTemporary
          ? emptyResult("dns_unavailable", "UNKNOWN", elapsed())
          : { ...emptyResult("dns", "DOWN", elapsed()), ...tlsFields(tls) };
      }
      const errorCode = pinned.reason === "invalid_url" ? "invalid_url" : "blocked_url";
      return emptyResult(errorCode, "UNKNOWN", elapsed());
    }

    let response: TransportResponse;
    try {
      response = await transport({
        target: pinned.target,
        address: pinned.address,
        timeoutMs: Math.max(1, timeoutMs - (clock() - startedAt)),
      });
    } catch (error) {
      if (error instanceof TlsVerificationError) {
        return {
          ...emptyResult("tls", "DOWN", elapsed()),
          sslValid: false,
          sslExpiresAt: parseValidTo(error.validTo),
        };
      }
      return { ...emptyResult(errorCodeFromNetworkError(error), "DOWN", elapsed()), ...tlsFields(tls) };
    }

    tls ??= response.tls;

    if (REDIRECT_STATUSES.has(response.status) && response.location) {
      let next: URL;
      try {
        next = new URL(response.location, pinned.target.url);
      } catch {
        return emptyResult("invalid_url", "UNKNOWN", elapsed());
      }
      current = next.toString();
      continue;
    }

    return {
      httpStatus: response.status,
      availability: classifyAvailability(response.status),
      responseTimeMs: elapsed(),
      errorCode: null,
      ...tlsFields(tls),
    };
  }

  return { ...emptyResult("too_many_redirects", "DOWN", elapsed()), ...tlsFields(tls) };
}

function tlsFields(tls: TlsObservation | null): Pick<ProbeResult, "sslValid" | "sslExpiresAt"> {
  if (!tls) {
    return { sslValid: null, sslExpiresAt: null };
  }
  return { sslValid: tls.authorized, sslExpiresAt: parseValidTo(tls.validTo) };
}

function withDeadline<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(timeoutError()), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
