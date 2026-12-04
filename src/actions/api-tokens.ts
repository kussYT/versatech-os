"use server";

import { revalidatePath } from "next/cache";
import { requireActor } from "@/lib/crm/actor";
import { formatDate } from "@/lib/dates";
import { logServerError } from "@/lib/observability/log-error";
import {
  ACTIVE_TOKEN_LIST_LIMIT,
  issueApiToken,
  listActiveApiTokens,
  listProjectChoices,
  revokeApiToken,
} from "@/lib/vos-api/tokens";
import {
  COCKPIT_WIDGET_INTEGRATION_NAME,
  COCKPIT_WIDGET_OPERATION,
  parseWidgetTokenRequest,
  resolveAllProjectsScope,
  widgetTokenExpiry,
} from "@/lib/vos-api/widget-token";

const WIDGET_SETTINGS_PATH = "/parametres/widget";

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
    revalidatePath(WIDGET_SETTINGS_PATH);
    return { ok: true, tokenId: result.data.tokenId, integrationId: "", expiresAt: "" };
  } catch (error) {
    logServerError("api-token.revoke", error);
    return { ok: false, message: "Impossible de révoquer le jeton." };
  }
}

export type CockpitWidgetTokenResult =
  | {
      ok: true;
      tokenId: string;
      expiresAt: string;
      projectCount: number;
      revokedPreviousCount: number;
      /** Vrai si la rotation demandée n'a pas pu tout révoquer : l'ancien jeton peut rester valide. */
      rotationIncomplete: boolean;
      /** Remis une seule fois. Ne jamais l'écrire dans un journal, une URL ou le stockage du navigateur. */
      token: string;
    }
  | { ok: false; message: string };

/**
 * Émet un jeton `cockpit.read` pour le widget bureau (ADMIN seulement, contrôlé
 * par `issueApiToken`). La date d'expiration est calculée côté serveur.
 */
export async function issueCockpitWidgetToken(input: {
  days: number;
  scope: "all" | "selection";
  projectIds: string[];
  label?: string;
  revokePrevious?: boolean;
}): Promise<CockpitWidgetTokenResult> {
  const auth = await requireActor();
  if (!auth.ok) {
    return { ok: false, message: auth.result.message ?? "Authentification requise." };
  }
  if (auth.actor.role !== "ADMIN") {
    return { ok: false, message: "Seul un administrateur peut émettre un jeton." };
  }

  const parsed = parseWidgetTokenRequest(input);
  if (!parsed.ok) {
    return { ok: false, message: parsed.message };
  }
  const request = parsed.value;

  try {
    let projectIds = request.projectIds;
    if (request.scope === "all") {
      const choices = await listProjectChoices({ admin: auth.actor });
      if (!choices.ok) {
        return { ok: false, message: choices.message };
      }
      const scope = resolveAllProjectsScope(choices.data.map((project) => project.id));
      if (!scope.ok) {
        return { ok: false, message: scope.message };
      }
      projectIds = scope.projectIds;
    }

    const now = new Date();
    const issued = await issueApiToken({
      admin: auth.actor,
      integrationName: COCKPIT_WIDGET_INTEGRATION_NAME,
      label: request.label ?? `Widget bureau du ${formatDate(now)}`,
      expiresAt: widgetTokenExpiry(now, request.days),
      operations: [COCKPIT_WIDGET_OPERATION],
      projectIds,
    });
    if (!issued.ok) {
      return { ok: false, message: issued.message };
    }

    let revokedPreviousCount = 0;
    let rotationIncomplete = false;
    if (request.revokePrevious) {
      try {
        const active = await listActiveApiTokens({
          admin: auth.actor,
          integrationName: COCKPIT_WIDGET_INTEGRATION_NAME,
        });
        if (active.ok) {
          if (active.data.length >= ACTIVE_TOKEN_LIST_LIMIT) {
            rotationIncomplete = true;
          }
          for (const row of active.data) {
            if (
              row.tokenId !== issued.data.tokenId &&
              row.integrationName === COCKPIT_WIDGET_INTEGRATION_NAME
            ) {
              const revoked = await revokeApiToken({ admin: auth.actor, tokenId: row.tokenId });
              if (revoked.ok) {
                revokedPreviousCount += 1;
              } else {
                rotationIncomplete = true;
              }
            }
          }
        } else {
          rotationIncomplete = true;
        }
      } catch (error) {
        rotationIncomplete = true;
        logServerError("api-token.rotate", error);
      }
    }

    revalidatePath(WIDGET_SETTINGS_PATH);
    return {
      ok: true,
      tokenId: issued.data.tokenId,
      expiresAt: issued.data.expiresAt,
      projectCount: projectIds.length,
      revokedPreviousCount,
      rotationIncomplete,
      token: issued.data.token,
    };
  } catch (error) {
    logServerError("api-token.issue-widget", error);
    return { ok: false, message: "Impossible d'émettre le jeton." };
  }
}
