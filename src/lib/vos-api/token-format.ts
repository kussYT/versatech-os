import { createHash, randomBytes } from "node:crypto";

/** 32 octets en base64url, sans padding : 43 caractères. */
const TOKEN_PATTERN = /^vos_[A-Za-z0-9_-]{43}$/;

export function generateApiToken(): string {
  return `vos_${randomBytes(32).toString("base64url")}`;
}

/** Empreinte de recherche. Le secret n'est pas réversible. */
export function hashApiToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function parseAuthorization(
  header: string,
): { ok: true; token: string } | { ok: false } {
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header);
  if (!match) {
    return { ok: false };
  }
  const token = match[1];
  if (!token || !TOKEN_PATTERN.test(token)) {
    return { ok: false };
  }
  return { ok: true, token };
}
