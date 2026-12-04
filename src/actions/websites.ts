"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/lib/crm/action-result";
import { requireActor } from "@/lib/crm/actor";
import { revalidateCrm } from "@/lib/crm/revalidate";
import { logServerError } from "@/lib/observability/log-error";
import { setCompanyWebsiteProject } from "@/lib/website/project-link";

export async function setCompanyWebsiteProjectAction(input: {
  companyId: string;
  projectId: string | null;
}): Promise<ActionResult> {
  const auth = await requireActor();
  if (!auth.ok) {
    return auth.result;
  }

  try {
    const result = await setCompanyWebsiteProject(input, auth.actor);
    if (!result.ok) {
      return {
        ok: false,
        message: result.message,
        ...(result.fieldErrors ? { fieldErrors: result.fieldErrors } : {}),
      };
    }

    if (!result.data.unchanged) {
      revalidateCrm(result.data.companyId);
      revalidatePath("/sites");
    }
    return {
      ok: true,
      message: result.data.unchanged
        ? "Projet site inchangé."
        : result.data.projectId
          ? "Projet site enregistré."
          : "Projet site automatique rétabli.",
      data: { companyId: result.data.companyId },
    };
  } catch (error) {
    logServerError("websites", error);
    return { ok: false, message: "Impossible d'enregistrer le projet site. Réessayez." };
  }
}
