import "server-only";

import { NextResponse } from "next/server";
import { requireRequestActor } from "@/lib/auth/request-actor";
import type { SessionUser } from "@/lib/auth/types";
import { logServerError } from "@/lib/observability/log-error";
import type { ApiGrant } from "./access";
import { vosFailure, type VosResult } from "./http";
import { parseAuthorization } from "./token-format";
import { authenticateApiToken } from "./tokens";

export function vosResponse<T>(result: VosResult<T>) {
  return NextResponse.json(result.body, { status: result.status });
}

export function vosDependencyResponse(context: string, error: unknown) {
  logServerError(context, error);
  return vosResponse(vosFailure("DEPENDENCY", "Impossible de traiter la requête. Réessayez."));
}

const BEARER_MESSAGES = {
  invalid: "Jeton invalide.",
  expired: "Jeton expiré.",
  revoked: "Jeton révoqué.",
} as const;

export type VosRequestAuth =
  | { ok: true; actor: SessionUser; grant: null }
  | { ok: true; actor: null; grant: ApiGrant }
  | { ok: false; response: NextResponse };

/**
 * Un en-tête Authorization est toujours traité comme un jeton.
 * S'il est invalide, l'appel est refusé, même si un cookie de session est présent.
 * Sans cet en-tête, la session navigateur reste acceptée.
 */
export async function requireVosActor(request?: Request): Promise<VosRequestAuth> {
  const header = request?.headers.get("authorization");
  if (header !== null && header !== undefined) {
    const parsed = parseAuthorization(header);
    if (!parsed.ok) {
      return { ok: false, response: vosResponse(vosFailure("AUTH_REQUIRED", BEARER_MESSAGES.invalid)) };
    }
    const token = await authenticateApiToken(parsed.token);
    if (!token.ok) {
      return {
        ok: false,
        response: vosResponse(vosFailure("AUTH_REQUIRED", BEARER_MESSAGES[token.reason])),
      };
    }
    return { ok: true, actor: null, grant: token.grant };
  }

  const auth = await requireRequestActor();
  if (!auth.ok) {
    return { ok: false, response: vosResponse(vosFailure("AUTH_REQUIRED", "Authentification requise.")) };
  }
  return { ok: true, actor: auth.actor, grant: null };
}

export async function readJsonBody(
  request: Request,
): Promise<{ ok: true; value: unknown } | { ok: false; response: NextResponse }> {
  try {
    return { ok: true, value: await request.json() };
  } catch {
    return {
      ok: false,
      response: vosResponse(vosFailure("VALIDATION", "Le corps de la requête doit être du JSON.")),
    };
  }
}
