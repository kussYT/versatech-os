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

export async function createProjectNote(actor: SessionUser, input: { projectId: string; body: string }) {
  if (!actor.id) {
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
  await prisma.projectNote.create({
    data: { projectId, body, authorId: actor.id },
    select: { id: true },
  });
  return serviceOk({ projectId });
}

/** Caller must authenticate. */
export async function loadProjectNotes(projectId: string) {
  const notes = await prisma.projectNote.findMany({
    where: { projectId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, body: true, createdAt: true, author: { select: { name: true } } },
  });
  return notes.map((note) => ({ ...note, createdAt: note.createdAt.toISOString() }));
}
