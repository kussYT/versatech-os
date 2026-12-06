import "server-only";

import { requireAuthenticatedUser } from "@/lib/auth/dal";

import type {
  MilestoneStatus,
  Prisma,
  Priority,
  ProjectStatus,
  QuoteStatus,
  TaskStatus,
} from "@/generated/prisma/client";
import { OPEN_TASK_STATUSES, projectProgress } from "@/lib/crm/constants";
import {
  computeFinanceTotals,
  effectivePaymentStatus,
  neutralizeOpenPaymentsOnAbandonedQuotes,
  type FinanceTotals,
} from "@/lib/finance";
import { prisma } from "@/lib/db/prisma";
import { endOfToday } from "@/lib/dates";
import { taskScopeWhere, type TaskScope } from "@/lib/services/tasks/scope";
import { loadProjectNotes } from "@/lib/projects/notes";
import {
  listDocumentsForProject,
  type DocumentRecord,
} from "@/lib/queries/documents";
import type { PaymentListItem } from "@/lib/queries/payments";

export type ProjectListItem = {
  id: string;
  name: string;
  status: ProjectStatus;
  dueDate: string | null;
  progress: number;
  openTaskCount: number;
  /** Prochain jalon PENDING réel (pas un % inventé). */
  nextMilestone: {
    name: string;
    dueAt: string | null;
  } | null;
  company: {
    id: string;
    name: string;
  };
};

export type ProjectDetail = {
  id: string;
  name: string;
  status: ProjectStatus;
  description: string | null;
  startDate: string | null;
  dueDate: string | null;
  amount: string | null;
  progress: number;
  planeProjectId: string | null;
  planeIdentifier: string | null;
  company: {
    id: string;
    name: string;
  };
  tasks: {
    id: string;
    title: string;
    description: string | null;
    status: TaskStatus;
    priority: Priority;
    dueAt: string | null;
  }[];
  milestones: {
    id: string;
    name: string;
    status: MilestoneStatus;
    dueAt: string | null;
  }[];
  activity: {
    id: string;
    action: string;
    createdAt: string;
  }[];
  repositories: {
    id: string;
    owner: string;
    name: string;
    url: string;
    defaultBranch: string;
  }[];
  quotes: {
    id: string;
    reference: string;
    status: QuoteStatus;
    amountIncTax: string;
  }[];
  payments: PaymentListItem[];
  finance: FinanceTotals;
  documents: DocumentRecord[];
  notes: Awaited<ReturnType<typeof loadProjectNotes>>;
};

export type TaskListItem = {
  id: string;
  title: string;
  dueAt: string | null;
  priority: Priority;
  status: TaskStatus;
  project: {
    id: string;
    name: string;
  } | null;
  company: {
    id: string;
    name: string;
  } | null;
};

export type LoadOpenTasksInput = {
  take?: number;
  companyId?: string;
  projectId?: string;
  dueAt?: {
    lt?: Date;
    lte?: Date;
    gt?: Date;
    gte?: Date;
  };
  /** Upcoming bucket: due after `dueAt.gt` **or** null dueAt (TOOLS-V1). */
  includeNullDueAt?: boolean;
  /** Filtre de portée (perso / projet) ; voir `taskScopeWhere`. */
  scopeWhere?: Prisma.TaskWhereInput;
};

const openTaskSelect = {
  id: true,
  title: true,
  dueAt: true,
  priority: true,
  status: true,
  project: { select: { id: true, name: true } },
  company: { select: { id: true, name: true } },
} as const;

function toTaskListItem(task: {
  id: string;
  title: string;
  dueAt: Date | null;
  priority: TaskListItem["priority"];
  status: TaskListItem["status"];
  project: TaskListItem["project"];
  company: TaskListItem["company"];
}): TaskListItem {
  return {
    id: task.id,
    title: task.title,
    dueAt: task.dueAt?.toISOString() ?? null,
    priority: task.priority,
    status: task.status,
    project: task.project,
    company: task.company,
  };
}

/** Caller must authenticate. Open tasks = TODO | IN_PROGRESS. */
export async function loadOpenTasks(input: LoadOpenTasksInput = {}): Promise<TaskListItem[]> {
  const dueFilter = input.dueAt
    ? input.includeNullDueAt
      ? { OR: [{ dueAt: input.dueAt }, { dueAt: null }] }
      : { dueAt: input.dueAt }
    : {};

  const tasks = await prisma.task.findMany({
    where: {
      status: { in: [...OPEN_TASK_STATUSES] },
      ...(input.companyId ? { companyId: input.companyId } : {}),
      ...(input.projectId ? { projectId: input.projectId } : {}),
      ...dueFilter,
      ...(input.scopeWhere ? { AND: [input.scopeWhere] } : {}),
    },
    orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    ...(input.take != null ? { take: input.take } : {}),
    select: openTaskSelect,
  });

  return tasks.map(toTaskListItem);
}

export async function listOpenTasks(scope: TaskScope = "all"): Promise<TaskListItem[]> {
  const actor = await requireAuthenticatedUser();
  return loadOpenTasks({ scopeWhere: taskScopeWhere(scope, actor.id) });
}

export const PERSONAL_HOME_TASK_LIMIT = 6;

/**
 * Tâches perso de l'acteur à surfacer sur l'accueil : urgentes ou échues
 * (retard + aujourd'hui, Europe/Paris). Lecture seule, nécessite un acteur authentifié.
 */
export async function loadPersonalHomeTasks(
  actorId: string,
  now: Date = new Date(),
): Promise<TaskListItem[]> {
  return loadOpenTasks({
    take: PERSONAL_HOME_TASK_LIMIT,
    scopeWhere: {
      AND: [
        taskScopeWhere("personal", actorId),
        { OR: [{ priority: "URGENT" }, { dueAt: { lte: endOfToday(now) } }] },
      ],
    },
  });
}

/** Caller must authenticate. */
export async function loadProjectExists(id: string): Promise<boolean> {
  const row = await prisma.project.findUnique({
    where: { id },
    select: { id: true },
  });
  return row != null;
}

export type DashboardTaskItem = {
  id: string;
  title: string;
  dueAt: string | null;
  priority: Priority;
  project: {
    id: string;
    name: string;
  } | null;
};

export async function listProjects(): Promise<ProjectListItem[]> {
  await requireAuthenticatedUser();
  const projects = await prisma.project.findMany({
    orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { name: "asc" }],
    include: {
      company: { select: { id: true, name: true } },
      tasks: { select: { status: true } },
      milestones: {
        select: { status: true, name: true, dueAt: true },
        orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
      },
    },
  });

  return projects.map((project) => {
    const next =
      project.milestones.find((milestone) => milestone.status === "PENDING") ?? null;
    return {
      id: project.id,
      name: project.name,
      status: project.status,
      dueDate: project.dueDate?.toISOString() ?? null,
      progress: projectProgress(project.tasks, project.milestones, project),
      openTaskCount: project.tasks.filter((task) =>
        (OPEN_TASK_STATUSES as readonly TaskStatus[]).includes(task.status),
      ).length,
      nextMilestone: next
        ? { name: next.name, dueAt: next.dueAt?.toISOString() ?? null }
        : null,
      company: project.company,
    };
  });
}

export async function getProjectDetail(id: string): Promise<ProjectDetail | null> {
  await requireAuthenticatedUser();
  const [project, documents, notes] = await Promise.all([
    prisma.project.findUnique({
      where: { id },
      include: {
        company: { select: { id: true, name: true } },
        tasks: { orderBy: [{ dueAt: "asc" }, { createdAt: "asc" }] },
        milestones: { orderBy: [{ dueAt: "asc" }, { createdAt: "asc" }] },
        repositories: { orderBy: [{ createdAt: "asc" }] },
        quotes: {
          orderBy: { createdAt: "desc" },
          select: { id: true, reference: true, status: true, amountIncTax: true },
        },
        payments: {
          orderBy: { createdAt: "desc" },
          include: {
            quote: { select: { id: true, reference: true, status: true } },
            project: { select: { id: true, name: true } },
          },
        },
      },
    }),
    listDocumentsForProject(id),
    loadProjectNotes(id),
  ]);

  if (!project) {
    return null;
  }

  const activity = await prisma.activityLog.findMany({
    where: {
      OR: [
        { entityType: "Project", entityId: project.id },
        { entityType: "Task", entityId: { in: project.tasks.map((task) => task.id) } },
        {
          entityType: "Milestone",
          entityId: { in: project.milestones.map((milestone) => milestone.id) },
        },
        {
          entityType: "Repository",
          entityId: { in: project.repositories.map((repository) => repository.id) },
        },
        {
          entityType: "Document",
          entityId: { in: documents.map((document) => document.id) },
        },
        {
          entityType: "Payment",
          entityId: { in: project.payments.map((payment) => payment.id) },
        },
      ],
    },
    orderBy: { createdAt: "desc" },
    take: 40,
    select: { id: true, action: true, createdAt: true },
  });

  return {
    id: project.id,
    name: project.name,
    status: project.status,
    description: project.description,
    startDate: project.startDate?.toISOString() ?? null,
    dueDate: project.dueDate?.toISOString() ?? null,
    amount: project.amount?.toString() ?? null,
    progress: projectProgress(project.tasks, project.milestones, project),
    planeProjectId: project.planeProjectId,
    planeIdentifier: project.planeIdentifier,
    company: project.company,
    tasks: project.tasks.map((task) => ({
      id: task.id,
      title: task.title,
      description: task.description,
      status: task.status,
      priority: task.priority,
      dueAt: task.dueAt?.toISOString() ?? null,
    })),
    milestones: project.milestones.map((milestone) => ({
      id: milestone.id,
      name: milestone.name,
      status: milestone.status,
      dueAt: milestone.dueAt?.toISOString() ?? null,
    })),
    activity: activity.map((item) => ({
      id: item.id,
      action: item.action,
      createdAt: item.createdAt.toISOString(),
    })),
    repositories: project.repositories
      .filter((repository) => repository.provider === "github")
      .map((repository) => ({
        id: repository.id,
        owner: repository.owner,
        name: repository.name,
        url: repository.url,
        defaultBranch: repository.defaultBranch,
      })),
    quotes: project.quotes.map((quote) => ({
      id: quote.id,
      reference: quote.reference,
      status: quote.status,
      amountIncTax: quote.amountIncTax.toString(),
    })),
    payments: project.payments.map((payment) => ({
      id: payment.id,
      label: payment.label,
      amount: payment.amount.toString(),
      status: payment.status,
      effectiveStatus: effectivePaymentStatus(payment.status, payment.dueAt),
      dueAt: payment.dueAt?.toISOString() ?? null,
      paidAt: payment.paidAt?.toISOString() ?? null,
      externalReference: payment.externalReference,
      createdAt: payment.createdAt.toISOString(),
      company: project.company,
      quote: payment.quote,
      project: payment.project,
    })),
    finance: computeFinanceTotals(
      project.quotes
        .filter((quote) => quote.status === "ACCEPTED")
        .map((quote) => ({
          id: quote.id,
          amount: quote.amountIncTax.toString(),
          projectId: project.id,
        })),
      neutralizeOpenPaymentsOnAbandonedQuotes(
        project.payments.map((payment) => ({
          amount: payment.amount.toString(),
          status: payment.status,
          dueAt: payment.dueAt,
          quoteId: payment.quote?.id ?? null,
          projectId: payment.project?.id ?? project.id,
        })),
        new Set(
          project.quotes
            .filter((quote) => quote.status === "ABANDONED")
            .map((quote) => quote.id),
        ),
      ),
    ),
    documents,
    notes,
  };
}

/** Caller must authenticate. Open tasks = TODO | IN_PROGRESS. */
export async function loadTaskDashboard(limit = 5) {
  const [openCount, preview] = await Promise.all([
    prisma.task.count({
      where: { status: { in: [...OPEN_TASK_STATUSES] } },
    }),
    prisma.task.findMany({
      where: { status: { in: [...OPEN_TASK_STATUSES] } },
      orderBy: [{ dueAt: "asc" }, { createdAt: "asc" }],
      take: limit,
      select: {
        id: true,
        title: true,
        dueAt: true,
        priority: true,
        project: { select: { id: true, name: true } },
      },
    }),
  ]);

  return {
    openCount,
    preview: preview.map((task) => ({
      id: task.id,
      title: task.title,
      dueAt: task.dueAt?.toISOString() ?? null,
      priority: task.priority,
      project: task.project,
    })),
  };
}

export async function getTaskDashboard(limit = 5) {
  await requireAuthenticatedUser();
  return loadTaskDashboard(limit);
}
