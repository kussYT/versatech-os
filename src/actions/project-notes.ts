"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/lib/crm/action-result";
import { requireActor } from "@/lib/crm/actor";
import { readString } from "@/lib/crm/form-data";
import { logServerError } from "@/lib/observability/log-error";
import { createProjectNote } from "@/lib/projects/notes";
import { toActionResult } from "@/lib/services/_shared/result";

export async function addProjectNote(_previous: ActionResult, formData: FormData): Promise<ActionResult> {
  const auth = await requireActor();
  if (!auth.ok) {
    return auth.result;
  }

  try {
    const result = await createProjectNote(auth.actor, {
      projectId: readString(formData, "projectId"),
      body: readString(formData, "body"),
    });
    if (result.ok) {
      revalidatePath(`/projets/${result.data.projectId}`);
    }
    return toActionResult(result);
  } catch (error) {
    logServerError("project-notes", error);
    return { ok: false, message: "Impossible d’ajouter la note. Réessayez." };
  }
}
