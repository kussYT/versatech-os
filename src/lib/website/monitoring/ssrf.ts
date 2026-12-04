/**
 * Garde anti-SSRF du monitoring de sites (VTOS-14).
 *
 * `Company.website` est une saisie utilisateur : le worker ne peut contacter que des hôtes
 * publics, en HTTP(S) sur les ports standards. Chaque saut (redirections comprises) repasse
 * ici ; la connexion est ensuite épinglée sur l'adresse validée (pas de seconde résolution DNS).
 */

import { BlockList, isIP } from "node:net";

export type MonitorUrlRefusal =
  | "invalid_url"
  | "unsupported_protocol"
  | "credentials_not_allowed"
  | "port_not_allowed"
  | "host_not_allowed"
  | "address_not_allowed"
  | "dns_failure";

export type MonitorTarget = {
  url: URL;
  protocol: "http:" | "https:";
  hostname: string;
  port: number;
  path: string;
};

export type ResolvedAddress = { address: string; family: 4 | 6 };

export type MonitorUrlResult =
  | { ok: true; target: MonitorTarget }
  | { ok: false; reason: MonitorUrlRefusal };

export type AddressResolver = (hostname: string) => Promise<readonly ResolvedAddress[]>;

export type PinnedTarget =
  | { ok: true; target: MonitorTarget; address: ResolvedAddress }
  | { ok: false; reason: MonitorUrlRefusal; dnsTemporary?: boolean };

const ALLOWED_PORTS = new Set([80, 443]);

const FORBIDDEN_HOST_SUFFIXES = [
  ".localhost",
  ".local",
  ".localdomain",
  ".internal",
  ".intranet",
  ".lan",
  ".home",
  ".corp",
  ".home.arpa",
] as const;

// Deux listes distinctes : `BlockList.check` applique les sous-réseaux IPv6 (dont ::ffff:0:0/96)
// aux adresses IPv4 via leur forme « mappée », ce qui bloquerait tout IPv4.
const blockedV4 = new BlockList();
const blockedV6 = new BlockList();

function blockV4(network: string, prefix: number) {
  blockedV4.addSubnet(network, prefix, "ipv4");
}

function blockV6(network: string, prefix: number) {
  blockedV6.addSubnet(network, prefix, "ipv6");
}

blockV4("0.0.0.0", 8);
blockV4("10.0.0.0", 8);
blockV4("100.64.0.0", 10);
blockV4("127.0.0.0", 8);
blockV4("169.254.0.0", 16);
blockV4("172.16.0.0", 12);
blockV4("192.0.0.0", 24);
blockV4("192.0.2.0", 24);
blockV4("192.88.99.0", 24);
blockV4("192.168.0.0", 16);
blockV4("198.18.0.0", 15);
blockV4("198.51.100.0", 24);
blockV4("203.0.113.0", 24);
blockV4("224.0.0.0", 4);
blockV4("240.0.0.0", 4);

blockV6("::", 128);
blockV6("::1", 128);
blockV6("::ffff:0:0", 96);
blockV6("64:ff9b::", 96);
blockV6("64:ff9b:1::", 48);
blockV6("100::", 64);
blockV6("2001::", 32);
blockV6("2001:db8::", 32);
blockV6("2002::", 16);
blockV6("fc00::", 7);
blockV6("fe80::", 10);
blockV6("fec0::", 10);
blockV6("ff00::", 8);

function stripBrackets(hostname: string) {
  return hostname.startsWith("[") && hostname.endsWith("]") ? hostname.slice(1, -1) : hostname;
}

/** Vrai pour une adresse IP routable publiquement. Toute valeur illisible est refusée. */
export function isPublicIpAddress(address: string): boolean {
  const bare = stripBrackets(address).split("%")[0] ?? "";
  const family = isIP(bare);
  if (family === 0) {
    return false;
  }
  return family === 4 ? !blockedV4.check(bare, "ipv4") : !blockedV6.check(bare, "ipv6");
}

function hostnameRefusal(hostname: string): MonitorUrlRefusal | null {
  const host = stripBrackets(hostname).toLowerCase().replace(/\.$/, "");
  if (!host) {
    return "host_not_allowed";
  }

  if (isIP(host) !== 0) {
    return isPublicIpAddress(host) ? null : "address_not_allowed";
  }

  if (host === "localhost" || !host.includes(".")) {
    return "host_not_allowed";
  }
  if (FORBIDDEN_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))) {
    return "host_not_allowed";
  }
  return null;
}

/**
 * Validation syntaxique : protocole, identifiants, port, nom d'hôte. Sans réseau.
 * Les formes numériques exotiques (`0x7f.1`, `2130706433`) sont normalisées par `URL`.
 */
export function parseMonitorUrl(raw: string): MonitorUrlResult {
  const trimmed = raw.trim();
  if (!trimmed || /[\s\u0000-\u001f]/.test(trimmed)) {
    return { ok: false, reason: "invalid_url" };
  }

  const href = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return { ok: false, reason: "invalid_url" };
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { ok: false, reason: "unsupported_protocol" };
  }
  if (url.username || url.password) {
    return { ok: false, reason: "credentials_not_allowed" };
  }

  const port = url.port ? Number(url.port) : url.protocol === "https:" ? 443 : 80;
  if (!ALLOWED_PORTS.has(port)) {
    return { ok: false, reason: "port_not_allowed" };
  }

  const refusal = hostnameRefusal(url.hostname);
  if (refusal) {
    return { ok: false, reason: refusal };
  }

  return {
    ok: true,
    target: {
      url,
      protocol: url.protocol,
      hostname: stripBrackets(url.hostname),
      port,
      path: `${url.pathname || "/"}${url.search}`,
    },
  };
}

/** Vérifie l'URL, résout le DNS et exige que *toutes* les adresses soient publiques. */
export async function resolvePinnedTarget(
  raw: string,
  resolve: AddressResolver,
): Promise<PinnedTarget> {
  const parsed = parseMonitorUrl(raw);
  if (!parsed.ok) {
    return parsed;
  }
  const { target } = parsed;

  if (isIP(target.hostname) !== 0) {
    return {
      ok: true,
      target,
      address: { address: target.hostname, family: isIP(target.hostname) === 4 ? 4 : 6 },
    };
  }

  let addresses: readonly ResolvedAddress[];
  try {
    addresses = await resolve(target.hostname);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    return { ok: false, reason: "dns_failure", dnsTemporary: code !== "ENOTFOUND" && code !== "ENODATA" };
  }

  if (addresses.length === 0) {
    return { ok: false, reason: "dns_failure" };
  }
  if (!addresses.every((entry) => isPublicIpAddress(entry.address))) {
    return { ok: false, reason: "address_not_allowed" };
  }

  return { ok: true, target, address: addresses[0]! };
}
