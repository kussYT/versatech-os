import { DEFAULT_AFTER_LOGIN_PATH, LOGIN_PATH } from "@/lib/auth/config";

export const HEALTH_PATH = "/api/health";

export function isLoginPath(pathname: string) {
  return pathname === LOGIN_PATH || pathname.startsWith(`${LOGIN_PATH}/`);
}

export function isHealthPath(pathname: string) {
  return pathname === HEALTH_PATH || pathname.startsWith(`${HEALTH_PATH}/`);
}

export function isPublicPath(pathname: string) {
  return isLoginPath(pathname) || isHealthPath(pathname);
}

/** Petite fenêtre « Aujourd'hui » (PWA, VTOS-17) : session requise, sans le chrome de l'application. */
export function isWidgetPath(pathname: string) {
  return pathname === "/widget" || pathname.startsWith("/widget/");
}

/** Versioned VOS HTTP contract. Not public: callers still need a valid session. */
export function isVosApiPath(pathname: string) {
  return pathname === "/api/v1" || pathname.startsWith("/api/v1/");
}

export type UnauthenticatedEntry = "allow" | "vos-api" | "login";

/**
 * What an anonymous request receives.
 * `/api/v1` stays out of `isPublicPath` and answers 401 JSON instead of the login page,
 * unless the caller presents an Authorization header. The route then accepts or refuses the token.
 * `/api/ai` stays on the login gate and is never public.
 */
export function anonymousVosApiShouldReject(pathname: string, authorizationHeader: string | null) {
  return unauthenticatedEntry(pathname) === "vos-api" && authorizationHeader === null;
}

export function unauthenticatedEntry(pathname: string): UnauthenticatedEntry {
  if (isPublicPath(pathname)) {
    return "allow";
  }
  if (isVosApiPath(pathname)) {
    return "vos-api";
  }
  return "login";
}

export function safeRedirectPath(value: string | null | undefined) {
  if (!value) {
    return DEFAULT_AFTER_LOGIN_PATH;
  }

  if (!value.startsWith("/") || value.startsWith("//") || value.includes("://")) {
    return DEFAULT_AFTER_LOGIN_PATH;
  }

  if (value.includes("\\") || value.includes("\n") || value.includes("\r")) {
    return DEFAULT_AFTER_LOGIN_PATH;
  }

  if (isPublicPath(value)) {
    return DEFAULT_AFTER_LOGIN_PATH;
  }

  return value;
}
