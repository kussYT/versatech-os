import "server-only";

import { z } from "zod";
import type { SessionUser } from "@/lib/auth/types";
import { fieldErrorsFromZod, type ServiceResult } from "@/lib/services/_shared/result";
import {
  authorizeTargetProject,
  authorizeVosActor,
  rejectOutsideGrant,
  type ApiGrant,
  type ProjectRef,
} from "./access";
import { fromService, vosFailure, vosSuccess, type VosResult } from "./http";

const noteBodySchema = z.strictObject({
  body: z.string().trim().min(1, "Saisissez une note.").max(4000, "Limitez la note à 4 000 caractères."),
});

export type VosCreatedNote = {
  projectId: string;
  noteId: string;
};

type CreateNote = (
  actor: SessionUser | null,
  input: { projectId: string; body: string; integrationId?: string },
) => Promise<ServiceResult<VosCreatedNote>>;

async function defaultCreateNote(
  actor: SessionUser | null,
  input: { projectId: string; body: string; integrationId?: string },
) {
  const { createProjectNote } = await import("@/lib/projects/notes");
  return createProjectNote(actor, input);
}

export async function addProjectNoteForApi(
  input: { actor: SessionUser | null; projectId: string; body: unknown; grant?: ApiGrant | null },
  deps: {
    loadProject?: (id: string) => Promise<ProjectRef | null>;
    createNote?: CreateNote;
  } = {},
): Promise<VosResult<VosCreatedNote>> {
  const auth = authorizeVosActor(input.actor, "notes.create", input.grant);
  if (!auth.ok) {
    return fromService(auth);
  }
  const projectId = input.projectId.trim();
  if (projectId) {
    const outside = rejectOutsideGrant(auth.data, projectId);
    if (outside) {
      return fromService(outside);
    }
  }

  const project = await authorizeTargetProject(projectId, deps.loadProject);
  if (!project.ok) {
    return fromService(project);
  }

  const parsed = noteBodySchema.safeParse(input.body);
  if (!parsed.success) {
    return vosFailure(
      "VALIDATION",
      "Vérifiez les champs de la note.",
      fieldErrorsFromZod(parsed.error),
    );
  }

  const createNote = deps.createNote ?? defaultCreateNote;
  const result = await createNote(auth.data.kind === "user" ? auth.data.user : null, {
    projectId: project.data.id,
    body: parsed.data.body,
    ...(auth.data.kind === "integration" ? { integrationId: auth.data.grant.integrationId } : {}),
  });
  if (!result.ok) {
    return fromService(result);
  }
  return vosSuccess({ projectId: result.data.projectId, noteId: result.data.noteId });
}
