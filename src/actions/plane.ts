"use server";

import type { ActionResult } from "@/lib/crm/action-result";
import { requireActor } from "@/lib/crm/actor";
import { readString } from "@/lib/crm/form-data";
import { revalidateProjects } from "@/lib/crm/revalidate";
import { prisma } from "@/lib/db/prisma";
import { fetchPlaneProjects } from "@/lib/integrations/plane";
import { logServerError } from "@/lib/observability/log-error";
import {
  fieldErrorsFromZod,
  linkPlaneProjectSchema,
  unlinkPlaneProjectSchema,
} from "@/lib/validations/plane";

export async function linkPlaneProject(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const auth = await requireActor();
  if (!auth.ok) {
    return auth.result;
  }
  const { actor } = auth;
  const parsed = linkPlaneProjectSchema.safeParse({
    projectId: readString(formData, "projectId"),
    planeProjectId: readString(formData, "planeProjectId"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      message: "Vérifiez les champs du formulaire.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }

  try {
    const project = await prisma.project.findUnique({
      where: { id: parsed.data.projectId },
      select: { id: true, companyId: true, planeProjectId: true },
    });
    if (!project) {
      return { ok: false, message: "Projet introuvable." };
    }

    // L'identifiant du projet Plane est vérifié côté serveur : le client ne
    // fournit jamais le préfixe des tickets.
    const planeProjects = await fetchPlaneProjects();
    if (!planeProjects.ok) {
      return { ok: false, message: planeProjects.error.message };
    }
    const planeProject = planeProjects.data.find(
      (item) => item.id === parsed.data.planeProjectId,
    );
    if (!planeProject) {
      return { ok: false, message: "Projet Plane introuvable dans ce workspace." };
    }

    await prisma.$transaction(async (tx) => {
      await tx.project.update({
        where: { id: project.id },
        data: {
          planeProjectId: planeProject.id,
          planeIdentifier: planeProject.identifier,
        },
      });
      await tx.activityLog.create({
        data: {
          actorId: actor.id,
          entityType: "Project",
          entityId: project.id,
          action: "plane.linked",
          metadata: {
            planeProjectId: planeProject.id,
            planeIdentifier: planeProject.identifier,
            previousPlaneProjectId: project.planeProjectId,
          },
        },
      });
    });

    revalidateProjects(project.companyId, project.id);
    return {
      ok: true,
      data: { projectId: project.id },
    };
  } catch (error) {
    logServerError("plane-link", error);
    return { ok: false, message: "Impossible de lier le projet Plane. Réessayez." };
  }
}

export async function unlinkPlaneProject(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const auth = await requireActor();
  if (!auth.ok) {
    return auth.result;
  }
  const { actor } = auth;
  const parsed = unlinkPlaneProjectSchema.safeParse({
    projectId: readString(formData, "projectId"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      message: "Projet introuvable.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }

  try {
    const project = await prisma.project.findUnique({
      where: { id: parsed.data.projectId },
      select: {
        id: true,
        companyId: true,
        planeProjectId: true,
        planeIdentifier: true,
      },
    });
    if (!project) {
      return { ok: false, message: "Projet introuvable." };
    }
    if (!project.planeProjectId) {
      return { ok: false, message: "Ce projet n'est lié à aucun projet Plane." };
    }

    await prisma.$transaction(async (tx) => {
      await tx.project.update({
        where: { id: project.id },
        data: { planeProjectId: null, planeIdentifier: null },
      });
      await tx.activityLog.create({
        data: {
          actorId: actor.id,
          entityType: "Project",
          entityId: project.id,
          action: "plane.unlinked",
          metadata: {
            planeProjectId: project.planeProjectId,
            planeIdentifier: project.planeIdentifier,
          },
        },
      });
    });

    revalidateProjects(project.companyId, project.id);
    return { ok: true, data: { projectId: project.id } };
  } catch (error) {
    logServerError("plane-link", error);
    return { ok: false, message: "Impossible de retirer le lien Plane. Réessayez." };
  }
}
