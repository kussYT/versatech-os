const DAY_MS = 86_400_000;

export const TOKEN_WARNING_DAYS = 14;
export const TOKEN_TARGET_LIFETIME_DAYS = 60;
export const TOKEN_MAX_LIFETIME_DAYS = 90;

export type TokenExpiry =
  | { level: "unknown" }
  | { level: "ok"; daysLeft: number }
  | { level: "warning"; daysLeft: number }
  | { level: "expired" };

/** Avertissement J-14 (ADR-016 §2). La date d'expiration est non secrète ; elle vient de la configuration, pas du jeton. */
export function tokenExpiry(expiresAtIso: string | null | undefined, nowMs: number): TokenExpiry {
  if (!expiresAtIso) return { level: "unknown" };
  const expiresAt = Date.parse(expiresAtIso);
  if (Number.isNaN(expiresAt)) return { level: "unknown" };
  const remaining = expiresAt - nowMs;
  if (remaining <= 0) return { level: "expired" };
  const daysLeft = Math.ceil(remaining / DAY_MS);
  return daysLeft <= TOKEN_WARNING_DAYS ? { level: "warning", daysLeft } : { level: "ok", daysLeft };
}

/** Expiration à demander à l'émission : 60 jours, jamais au-delà de la règle serveur de 90. */
export function recommendedExpiryIso(nowMs: number): string {
  return new Date(nowMs + TOKEN_TARGET_LIFETIME_DAYS * DAY_MS).toISOString();
}
