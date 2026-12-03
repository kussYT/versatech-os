import "server-only";

import { z } from "zod";
import type { SessionUser } from "@/lib/auth/types";
import { prisma } from "@/lib/db/prisma";
import {
  fieldErrorsFromZod,
  serviceFail,
  serviceOk,
} from "@/lib/services/_shared/result";

const noteInput = z.object({
  projectId: z.string().trim().min(1, "Sélectionnez un projet."),
  body: z.string().trim().min(1, "Saisissez une note.").max(4000, "Limitez la note à 4 000 caractères."),
});

export async function createProjectNote(
  actor: SessionUser | null,
  input: { projectId: string; body: string; integrationId?: string },
) {
  const integrationId = input.integrationId?.trim() || null;
  if (!integrationId && !actor?.id) {
    return serviceFail("AUTH_REQUIRED", "Authentification requise.");
  }
  const parsed = noteInput.safeParse(input);
  if (!parsed.success) {
    return serviceFail("VALIDATION", "Vérifiez les champs de la note.", fieldErrorsFromZod(parsed.error));
  }

  const { projectId, body } = parsed.data;
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true } });
  if (!project) {
    return serviceFail("NOT_FOUND", "Projet introuvable.");
  }
  const note = await prisma.$transaction(async (tx) => {
    const created = await tx.projectNote.create({
      data: {
        projectId,
        body,
        authorId: integrationId ? null : actor!.id,
        integrationId,
      },
      select: { id: true },
    });
    await tx.activityLog.create({
      data: {
        actorId: integrationId ? null : actor!.id,
        integrationId,
        entityType: "ProjectNote",
        entityId: created.id,
        action: "project.note_added",
        metadata: { projectId },
      },
    });
    return created;
  });
  return serviceOk({ projectId, noteId: note.id });
}

/** Caller must authenticate. */
export async function loadProjectNotes(projectId: string) {
  const notes = await prisma.projectNote.findMany({
    where: { projectId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      body: true,
      createdAt: true,
      author: { select: { name: true } },
      integration: { select: { name: true } },
    },
  });
  return notes.map((note) => ({
    id: note.id,
    body: note.body,
    createdAt: note.createdAt.toISOString(),
    author: note.author,
    integrationName: note.integration?.name ?? null,
  }));
}
