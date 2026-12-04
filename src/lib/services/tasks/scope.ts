import type { Prisma } from "@/generated/prisma/client";

export const TASK_SCOPES = ["all", "personal", "project"] as const;

export type TaskScope = (typeof TASK_SCOPES)[number];

export const TASK_SCOPE_LABELS: Record<TaskScope, string> = {
  all: "Toutes",
  personal: "Perso",
  project: "Projets & clients",
};

export function parseTaskScope(value: string | string[] | undefined | null): TaskScope {
  const raw = Array.isArray(value) ? value[0] : value;
  return (TASK_SCOPES as readonly string[]).includes(raw ?? "") ? (raw as TaskScope) : "all";
}

/** Tâche perso = ni projet ni entreprise (et assignée à son auteur). */
export function isPersonalTask(task: {
  project: unknown | null;
  company: unknown | null;
}): boolean {
  return task.project == null && task.company == null;
}

/**
 * Filtre Prisma des tâches par portée. Les tâches perso ne sont jamais visibles
 * que par l'acteur auquel elles sont assignées.
 */
export function taskScopeWhere(scope: TaskScope, actorId: string): Prisma.TaskWhereInput {
  const linked: Prisma.TaskWhereInput[] = [
    { projectId: { not: null } },
    { companyId: { not: null } },
  ];
  if (scope === "personal") {
    return { projectId: null, companyId: null, assignedToId: actorId };
  }
  if (scope === "project") {
    return { OR: linked };
  }
  return { OR: [...linked, { projectId: null, companyId: null, assignedToId: actorId }] };
}
