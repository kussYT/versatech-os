import "server-only";

import { createHash } from "node:crypto";

import type { Prisma } from "@/generated/prisma/client";
import type { SessionUser } from "@/lib/auth/types";
import {
  fieldErrorsFromZod,
  serviceFail,
  serviceOk,
  withActivitySource,
  type ActivitySource,
  type ServiceResult,
} from "@/lib/services/_shared/result";
import {
  canTransitionTask,
  classifyTaskAnchor,
  companyScopedTaskLinks,
  completedAtForTaskStatus,
  emptyToNull,
  personalTaskLinks,
  projectScopedTaskLinks,
  taskCreatedMetadata,
  type ProjectTaskRow,
  type ResolvedTaskLinks,
} from "./write-rules";
import {
  COMPANY_NOT_FOUND_MESSAGE,
  PROJECT_NOT_FOUND_MESSAGE,
  TASK_CREATE_VALIDATION_MESSAGE,
  TASK_NOT_FOUND_MESSAGE,
  TASK_STATUS_VALIDATION_MESSAGE,
  TASK_TRANSITION_NOT_ALLOWED_MESSAGE,
  createTaskInputSchema,
  updateTaskStatusInputSchema,
  type Priority,
  type TaskWriteStatus,
} from "./schema";

export type CreateTaskInput = {
  actor: SessionUser | null;
  /** Présent quand l'auteur est une intégration. Le journal porte alors cet id, pas un utilisateur. */
  integrationId?: string;
  title: string;
  priority?: Priority;
  dueAt?: Date | null;
  description?: string | null;
  projectId?: string | null;
  companyId?: string | null;
  /** Tâche perso (assignée à l'acteur, hors projet). Refusée pour une intégration. */
  personal?: boolean;
  source?: ActivitySource;
  requestId?: string;
};

export type UpdateTaskStatusInput = {
  actor: SessionUser;
  taskId: string;
  status: TaskWriteStatus;
  source?: ActivitySource;
};

export type TaskWriteResult = {
  taskId: string;
  projectId?: string;
  companyId?: string;
};

type TaskRow = {
  id: string;
  status: TaskWriteStatus;
  completedAt: Date | null;
  projectId: string | null;
  companyId: string | null;
};

type TaskCreateData = {
  title: string;
  description: string | null;
  status: "TODO";
  priority: Priority;
  dueAt: Date | null;
  companyId: string | null;
  opportunityId: string | null;
  projectId: string | null;
  assignedToId: string | null;
};

export type TaskWriteTx = {
  task: {
    create: (args: { data: TaskCreateData }) => Promise<{ id: string }>;
    createMany: (args: {
      data: TaskCreateData & { id: string };
      skipDuplicates: true;
    }) => Promise<{ count: number }>;
    update: (args: {
      where: { id: string };
      data: { status: TaskWriteStatus; completedAt: Date | null };
    }) => Promise<unknown>;
  };
  activityLog: {
    findFirst: (args: {
      where: {
        actorId?: string;
        integrationId?: string;
        entityType: "Task";
        entityId: string;
        action: "task.created";
        metadata: { path: ["requestFingerprint"]; equals: string };
      };
      select: { id: true };
    }) => Promise<{ id: string } | null>;
    create: (args: {
      data: {
        actorId: string | null;
        integrationId?: string | null;
        entityType: "Task";
        entityId: string;
        action: string;
        metadata: Record<string, string | number | boolean | null>;
      };
    }) => Promise<unknown>;
  };
};

export type TaskWriteStore = {
  project: {
    findUnique: (args: {
      where: { id: string };
      select: { id: true; companyId: true; opportunityId: true };
    }) => Promise<ProjectTaskRow | null>;
  };
  company: {
    findUnique: (args: {
      where: { id: string };
      select: { id: true };
    }) => Promise<{ id: string } | null>;
  };
  task: {
    findUnique: (args: { where: { id: string } }) => Promise<TaskRow | null>;
  };
  $transaction: <T>(fn: (tx: TaskWriteTx) => Promise<T>) => Promise<T>;
};

export type TaskWriteDeps = {
  store?: TaskWriteStore;
  now?: Date;
  /**
   * Shared `Prisma.TransactionClient` (AI confirm). When set, reads, mutation
   * and ActivityLog use this client — no nested `$transaction`.
   * UI Server Actions omit `tx`; the service opens its own transaction as today.
   */
  tx?: Prisma.TransactionClient;
};

async function resolveStore(store?: TaskWriteStore): Promise<TaskWriteStore> {
  if (store) {
    return store;
  }
  const { prisma } = await import("@/lib/db/prisma");
  return prisma as unknown as TaskWriteStore;
}

type TaskWriteClients = {
  read: Pick<TaskWriteStore, "project" | "company" | "task">;
  runWrite: <T>(fn: (tx: TaskWriteTx) => Promise<T>) => Promise<T>;
};

async function resolveWriteClients(deps: TaskWriteDeps): Promise<TaskWriteClients> {
  if (deps.tx) {
    const shared = deps.tx as unknown as TaskWriteStore & TaskWriteTx;
    return {
      read: shared,
      runWrite: (fn) => fn(shared),
    };
  }
  const db = await resolveStore(deps.store);
  return {
    read: db,
    runWrite: (fn) => db.$transaction(fn),
  };
}

function requireActorId(actor: SessionUser | null | undefined): ServiceResult<never> | null {
  if (!actor?.id) {
    return serviceFail("AUTH_REQUIRED", "Authentification requise.");
  }
  return null;
}

function toWriteResult(taskId: string, links: Pick<ResolvedTaskLinks, "companyId" | "projectId">): TaskWriteResult {
  return {
    taskId,
    ...(links.projectId ? { projectId: links.projectId } : {}),
    ...(links.companyId ? { companyId: links.companyId } : {}),
  };
}

async function resolveCreateLinks(
  db: Pick<TaskWriteStore, "project" | "company">,
  projectId?: string | null,
  companyId?: string | null,
  personal = false,
): Promise<ServiceResult<ResolvedTaskLinks>> {
  const anchor = classifyTaskAnchor(projectId, companyId, personal);

  if (anchor.kind === "none") {
    return serviceFail("VALIDATION", TASK_CREATE_VALIDATION_MESSAGE);
  }

  if (anchor.kind === "personal") {
    return serviceOk(personalTaskLinks());
  }

  if (anchor.kind === "company") {
    const company = await db.company.findUnique({
      where: { id: anchor.companyId },
      select: { id: true },
    });
    if (!company) {
      return serviceFail("NOT_FOUND", COMPANY_NOT_FOUND_MESSAGE);
    }
    return serviceOk(companyScopedTaskLinks(company.id));
  }

  const project = await db.project.findUnique({
    where: { id: anchor.projectId },
    select: { id: true, companyId: true, opportunityId: true },
  });
  if (!project) {
    return serviceFail("NOT_FOUND", PROJECT_NOT_FOUND_MESSAGE);
  }

  const scoped = projectScopedTaskLinks(project, anchor.requestedCompanyId);
  if (!scoped.ok) {
    return serviceFail("CONFLICT", scoped.message);
  }
  return serviceOk(scoped.links);
}

/**
 * Crée une tâche TODO.
 * Projet : company / opportunity copiés depuis le projet (comportement UI actuel).
 * Entreprise seule : `Task.companyId` sans `projectId` — pas de projet fantôme.
 * Perso (`personal: true`) : ni projet ni entreprise, `assignedToId` = acteur.
 */
export async function createTask(
  input: CreateTaskInput,
  deps: TaskWriteDeps = {},
): Promise<ServiceResult<TaskWriteResult>> {
  const integrationId = input.integrationId?.trim() || null;
  if (!integrationId) {
    const authError = requireActorId(input.actor);
    if (authError) {
      return authError;
    }
  }

  if (input.personal && integrationId) {
    return serviceFail("VALIDATION", TASK_CREATE_VALIDATION_MESSAGE);
  }

  const parsed = createTaskInputSchema.safeParse({
    requestId: input.requestId,
    title: input.title,
    priority: input.priority,
    dueAt: input.dueAt,
    description: input.description,
    projectId: input.projectId,
    companyId: input.companyId,
    ...(input.personal ? { personal: true } : {}),
  });
  if (!parsed.success) {
    return serviceFail(
      "VALIDATION",
      TASK_CREATE_VALIDATION_MESSAGE,
      fieldErrorsFromZod(parsed.error),
    );
  }

  const { read, runWrite } = await resolveWriteClients(deps);
  const linksResult = await resolveCreateLinks(
    read,
    parsed.data.projectId,
    parsed.data.companyId,
    parsed.data.personal === true,
  );
  if (!linksResult.ok) {
    return linksResult;
  }
  const links = linksResult.data;

  const data: TaskCreateData = {
    title: parsed.data.title,
    description: emptyToNull(parsed.data.description),
    status: "TODO",
    priority: parsed.data.priority,
    dueAt: parsed.data.dueAt ?? null,
    companyId: links.companyId,
    opportunityId: links.opportunityId,
    projectId: links.projectId,
    assignedToId: integrationId ? null : input.actor!.id,
  };
  const requestId = parsed.data.requestId;
  const actorKey = integrationId ? `integration:${integrationId}` : input.actor!.id;
  const taskId = requestId
    ? `task_${createHash("sha256").update(JSON.stringify([actorKey, requestId])).digest("hex")}`
    : undefined;
  const requestFingerprint = taskId
    ? createHash("sha256").update(JSON.stringify([
        data.projectId, data.title, data.description, data.priority, data.dueAt,
      ])).digest("hex")
    : undefined;

  return runWrite(async (tx) => {
    let id: string;
    if (taskId && requestFingerprint) {
      id = taskId;
      // PostgreSQL arbitrates competing inserts using the existing Task primary key.
      const inserted = await tx.task.createMany({ data: { ...data, id }, skipDuplicates: true });
      if (inserted.count === 0) {
        const previous = await tx.activityLog.findFirst({
          where: {
            ...(integrationId ? { integrationId } : { actorId: input.actor!.id }),
            entityType: "Task",
            entityId: id,
            action: "task.created",
            metadata: { path: ["requestFingerprint"], equals: requestFingerprint },
          },
          select: { id: true },
        });
        return previous
          ? serviceOk(toWriteResult(id, links))
          : serviceFail("CONFLICT", "Cette requête a déjà servi à créer une autre tâche.");
      }
    } else {
      ({ id } = await tx.task.create({ data }));
    }

    await tx.activityLog.create({
      data: {
        actorId: integrationId ? null : input.actor!.id,
        integrationId,
        entityType: "Task",
        entityId: id,
        action: "task.created",
        metadata: {
          ...taskCreatedMetadata(links, input.source),
          ...(requestFingerprint ? { requestFingerprint } : {}),
        },
      },
    });

    return serviceOk(toWriteResult(id, links));
  });
}

/**
 * Transitions TODO → IN_PROGRESS | CANCELED ; IN_PROGRESS → DONE | TODO | CANCELED.
 * DONE pose `completedAt`. Même statut = no-op.
 */
export async function updateTaskStatus(
  input: UpdateTaskStatusInput,
  deps: TaskWriteDeps = {},
): Promise<ServiceResult<TaskWriteResult>> {
  const authError = requireActorId(input.actor);
  if (authError) {
    return authError;
  }

  const parsed = updateTaskStatusInputSchema.safeParse({
    taskId: input.taskId,
    status: input.status,
  });
  if (!parsed.success) {
    return serviceFail(
      "VALIDATION",
      TASK_STATUS_VALIDATION_MESSAGE,
      fieldErrorsFromZod(parsed.error),
    );
  }

  const { read, runWrite } = await resolveWriteClients(deps);
  const existing = await read.task.findUnique({
    where: { id: parsed.data.taskId },
  });
  if (!existing) {
    return serviceFail("NOT_FOUND", TASK_NOT_FOUND_MESSAGE);
  }

  const resultPayload = toWriteResult(existing.id, {
    companyId: existing.companyId ?? "",
    projectId: existing.projectId,
  });

  if (existing.status === parsed.data.status) {
    return serviceOk(resultPayload);
  }

  if (!canTransitionTask(existing.status, parsed.data.status)) {
    return serviceFail("CONFLICT", TASK_TRANSITION_NOT_ALLOWED_MESSAGE);
  }

  const now = deps.now ?? new Date();
  const completedAt = completedAtForTaskStatus(parsed.data.status, existing.completedAt, now);

  await runWrite(async (tx) => {
    await tx.task.update({
      where: { id: existing.id },
      data: {
        status: parsed.data.status,
        completedAt,
      },
    });

    await tx.activityLog.create({
      data: {
        actorId: input.actor.id,
        entityType: "Task",
        entityId: existing.id,
        action: "task.status_changed",
        metadata: withActivitySource(
          {
            projectId: existing.projectId,
            fromStatus: existing.status,
            toStatus: parsed.data.status,
          },
          input.source,
        ),
      },
    });
  });

  return serviceOk(resultPayload);
}
