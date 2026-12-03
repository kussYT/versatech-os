"use server";

import { requireActor } from "@/lib/crm/actor";
import { logServerError } from "@/lib/observability/log-error";
import { issueApiToken, revokeApiToken } from "@/lib/vos-api/tokens";

export type ApiTokenActionResult =
  | {
      ok: true;
      tokenId: string;
      integrationId: string;
      expiresAt: string;
      /** Présent seulement à l'émission. Ne pas l'écrire dans un journal. */
      token?: string;
    }
  | { ok: false; message: string };

export async function issueApiAccessToken(input: {
  integrationName: string;
  label: string;
  expiresAt: string;
  operations: readonly string[];
  projectIds: readonly string[];
}): Promise<ApiTokenActionResult> {
  const auth = await requireActor();
  if (!auth.ok) {
    return { ok: false, message: auth.result.message ?? "Authentification requise." };
  }

  try {
    const result = await issueApiToken({
      admin: auth.actor,
      integrationName: input.integrationName,
      label: input.label,
      expiresAt: new Date(input.expiresAt),
      operations: input.operations,
      projectIds: input.projectIds,
    });
    if (!result.ok) {
      return { ok: false, message: result.message };
    }
    return {
      ok: true,
      tokenId: result.data.tokenId,
      integrationId: result.data.integrationId,
      expiresAt: result.data.expiresAt,
      token: result.data.token,
    };
  } catch (error) {
    logServerError("api-token.issue", error);
    return { ok: false, message: "Impossible d'émettre le jeton." };
  }
}

export async function revokeApiAccessToken(tokenId: string): Promise<ApiTokenActionResult> {
  const auth = await requireActor();
  if (!auth.ok) {
    return { ok: false, message: auth.result.message ?? "Authentification requise." };
  }

  try {
    const result = await revokeApiToken({ admin: auth.actor, tokenId });
    if (!result.ok) {
      return { ok: false, message: result.message };
    }
    return { ok: true, tokenId: result.data.tokenId, integrationId: "", expiresAt: "" };
  } catch (error) {
    logServerError("api-token.revoke", error);
    return { ok: false, message: "Impossible de révoquer le jeton." };
  }
}
