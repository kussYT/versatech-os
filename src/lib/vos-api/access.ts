import "server-only";

import type { SessionUser } from "@/lib/auth/types";
import { serviceFail, serviceOk, type ServiceResult } from "@/lib/services/_shared/result";

export const VOS_OPERATIONS = [
  "projects.search",
  "tasks.create",
  "notes.create",
  "today.read",
  "cockpit.read",
] as const;

export type VosOperation = (typeof VOS_OPERATIONS)[number];

/** Périmètre d'un jeton. `projectIds` est une liste explicite, jamais « tous les projets ». */
export type ApiGrant = {
  integrationId: string;
  tokenId: string;
  operations: readonly VosOperation[];
  projectIds: readonly string[];
};

export type VosPrincipal =
  | { kind: "user"; user: SessionUser }
  | { kind: "integration"; grant: ApiGrant };

const OPERATOR_ROLES = new Set<SessionUser["role"]>(["ADMIN", "MEMBER"]);

export type ProjectRef = {
  id: string;
  name: string;
  company: { id: string; name: string };
};

/**
 * V1 : un opérateur authentifié (ADMIN ou MEMBER) peut lire et écrire.
 * Le schéma n'a pas d'ACL par projet. Un rôle hors ADMIN|MEMBER est refusé.
 */
export function authorizeVosActor(
  actor: SessionUser | null | undefined,
  operation: VosOperation,
  grant?: ApiGrant | null,
): ServiceResult<VosPrincipal> {
  if (!VOS_OPERATIONS.includes(operation)) {
    return serviceFail("FORBIDDEN", "Droits insuffisants pour cette opération.");
  }
  if (grant) {
    if (!grant.integrationId || !grant.operations.includes(operation)) {
      return serviceFail("FORBIDDEN", "Cette opération n'est pas autorisée pour ce jeton.");
    }
    return serviceOk({ kind: "integration", grant });
  }
  if (!actor?.id?.trim()) {
    return serviceFail("AUTH_REQUIRED", "Authentification requise.");
  }
  if (!OPERATOR_ROLES.has(actor.role)) {
    return serviceFail("FORBIDDEN", "Droits insuffisants pour cette opération.");
  }
  return serviceOk({
    kind: "user",
    user: {
      id: actor.id,
      name: actor.name,
      email: actor.email,
      role: actor.role,
    },
  });
}

/** Hors périmètre : 403, sans aller lire le projet. Un utilisateur du navigateur n'est pas filtré. */
export function rejectOutsideGrant(
  principal: VosPrincipal,
  projectId: string,
): ServiceResult<never> | null {
  if (principal.kind === "user") {
    return null;
  }
  if (!principal.grant.projectIds.includes(projectId)) {
    return serviceFail("FORBIDDEN", "Ce projet n'est pas dans le périmètre du jeton.");
  }
  return null;
}

export async function loadProjectRef(projectId: string): Promise<ProjectRef | null> {
  const { prisma } = await import("@/lib/db/prisma");
  return prisma.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      name: true,
      company: { select: { id: true, name: true } },
    },
  });
}

/** Le projet ciblé doit exister. Sinon l'opération ne s'exécute pas. */
export async function authorizeTargetProject(
  projectId: string,
  loadProject: (id: string) => Promise<ProjectRef | null> = loadProjectRef,
): Promise<ServiceResult<ProjectRef>> {
  const id = projectId.trim();
  if (!id || id.length > 128) {
    return serviceFail("VALIDATION", "Identifiez le projet.", {
      projectId: ["Identifiez le projet."],
    });
  }
  const project = await loadProject(id);
  if (!project) {
    return serviceFail("NOT_FOUND", "Projet introuvable.");
  }
  return serviceOk({
    id: project.id,
    name: project.name,
    company: { id: project.company.id, name: project.company.name },
  });
}
