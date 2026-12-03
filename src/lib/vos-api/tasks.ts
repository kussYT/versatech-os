import "server-only";

import { z } from "zod";
import type { SessionUser } from "@/lib/auth/types";
import { fieldErrorsFromZod, type ServiceResult } from "@/lib/services/_shared/result";
import { PRIORITIES, isoDateTimeStringSchema } from "@/lib/services/tasks/schema";
import {
  authorizeTargetProject,
  authorizeVosActor,
  rejectOutsideGrant,
  type ApiGrant,
  type ProjectRef,
} from "./access";
import { fromService, vosFailure, vosSuccess, type VosResult } from "./http";

const taskBodySchema = z.strictObject({
  title: z.string().trim().min(1, "Le titre est obligatoire."),
  requestId: z
    .string()
    .regex(/^[0-9a-f]{32}$/, "La clé d'idempotence doit être 32 caractères hexadécimaux."),
  priority: z.enum(PRIORITIES).optional(),
  dueAt: z.union([isoDateTimeStringSchema, z.null()]).optional(),
  description: z.union([z.string(), z.null()]).optional(),
});

export type VosCreatedTask = {
  taskId: string;
  projectId?: string;
  companyId?: string;
};

type CreateTask = (input: {
  actor: SessionUser | null;
  integrationId?: string;
  title: string;
  priority?: (typeof PRIORITIES)[number];
  dueAt?: Date | null;
  description?: string | null;
  projectId: string;
  requestId: string;
}) => Promise<ServiceResult<VosCreatedTask>>;

async function defaultCreateTask(input: Parameters<CreateTask>[0]) {
  const { createTask } = await import("@/lib/services/tasks/write");
  return createTask(input);
}

export async function createTaskForApi(
  input: { actor: SessionUser | null; projectId: string; body: unknown; grant?: ApiGrant | null },
  deps: {
    loadProject?: (id: string) => Promise<ProjectRef | null>;
    createTask?: CreateTask;
  } = {},
): Promise<VosResult<VosCreatedTask>> {
  const auth = authorizeVosActor(input.actor, "tasks.create", input.grant);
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

  const parsed = taskBodySchema.safeParse(input.body);
  if (!parsed.success) {
    return vosFailure(
      "VALIDATION",
      "Vérifiez les champs de la tâche.",
      fieldErrorsFromZod(parsed.error),
    );
  }

  const createTask = deps.createTask ?? defaultCreateTask;
  const dueAt = parsed.data.dueAt == null ? parsed.data.dueAt : new Date(parsed.data.dueAt);
  const result = await createTask({
    actor: auth.data.kind === "user" ? auth.data.user : null,
    integrationId: auth.data.kind === "integration" ? auth.data.grant.integrationId : undefined,
    title: parsed.data.title,
    priority: parsed.data.priority,
    dueAt,
    description: parsed.data.description,
    projectId: project.data.id,
    requestId: parsed.data.requestId,
  });
  if (!result.ok) {
    return fromService(result);
  }
  return vosSuccess({
    taskId: result.data.taskId,
    ...(result.data.projectId ? { projectId: result.data.projectId } : {}),
    ...(result.data.companyId ? { companyId: result.data.companyId } : {}),
  });
}
