import "server-only";

import { requireAuthenticatedUser } from "@/lib/auth/dal";

import type { ProjectStatus } from "@/generated/prisma/client";
import type { CalendarItem } from "@/lib/calendar/types";
import { OPEN_TASK_STATUSES } from "@/lib/crm/constants";
import type { WorkAction } from "@/lib/dashboard/operations";
import { buildDailyInsight, civilDaysSinceParis, type DailyInsight } from "@/lib/dashboard/insight";
import {
  buildMonthlyCollectionSeries,
  type MonthlyCollectionPoint,
} from "@/lib/dashboard/monthly-collections";
import {
  addCivilDays,
  endOfParisDay,
  endOfToday,
  fromParisDateTime,
  parisParts,
  startOfToday,
} from "@/lib/dates";
import { prisma } from "@/lib/db/prisma";
import { centsToMoneyString, parseMoneyToCents, ZERO_MONEY } from "@/lib/money";
import { IN_PROGRESS_PROJECT_STATUSES, selectPrincipalProject } from "@/lib/projects/principal";
import { loadRecentActivity, type RecentActivityItem } from "@/lib/queries/activity";
import { loadCalendarItems } from "@/lib/queries/calendar";
import { loadOperationsDashboard } from "@/lib/queries/operations";
import { loadFinanceSnapshot } from "@/lib/queries/payments";
import { loadTodayTour, type TodayTour } from "@/lib/queries/tours";
import {
  compareProjectActions,
  countTodayAppointments,
  nextProjectAction,
  pickUpcomingHomeAgenda,
  type ProjectNextAction,
} from "@/lib/services/today/project-focus";

const AGENDA_DAYS = 7;
/** Composition Aujourd'hui : ≤3 RDV à l'écran. */
const AGENDA_LIMIT = 3;
/** Composition Aujourd'hui : ≤3 prochaines actions. */
const PRIORITY_ACTION_LIMIT = 3;
const NOTIFICATION_LIMIT = 12;
const RECENT_CLIENT_LIMIT = 6;
const ACTIVE_PROJECT_LIMIT = 5;
const RECENT_ACTIVITY_LIMIT = 8;

export type LoadDashboardHomeOptions = {
  /**
   * Année civile Paris pour les encaissements mensuels (modules secondaires).
   * Ignorée si `includeSecondaryModules` est false.
   */
  collectionYear?: number;
  /**
   * Modules hors composition maquette (encaissements mensuels, clients récents,
   * projets actifs détaillés, historique, tournée). Désactivés sur l'accueil `/`
   * pour éviter des requêtes inutiles. L'API v1 conserve le chargement complet.
   */
  includeSecondaryModules?: boolean;
};

const WAITING_QUOTE_STATUSES = ["SENT", "VIEWED"] as const;

export type DashboardFinance = {
  collected: string;
  signedUncollected: string;
  signed: string;
  scheduled: string;
};

export type DashboardWaitingQuotes = {
  count: number;
  /** Somme TTC des devis SENT|VIEWED (bigint cents → string). */
  totalAmount: string;
  /** Jours civils Paris depuis l'envoi du plus ancien devis en attente ; null si aucun `sentAt`. */
  oldestDays: number | null;
};

export type DashboardActiveProjects = {
  /** ACTIVE | WAITING_CLIENT | REVIEW. */
  count: number;
  /** ACTIVE avec une date de début renseignée et <= aujourd'hui (Paris). */
  inDevelopmentCount: number;
};

export type DashboardUrgentFollowUps = {
  /** Relances PENDING en retard (compte SQL exact). */
  count: number;
  /** Parmi les relances en retard : celles rattachées à une opportunité avec un devis SENT|VIEWED. */
  quoteCount: number;
  /** Relances PENDING dues aujourd'hui (Paris). */
  todayCount: number;
  /** Présent seulement s'il existe des échéances de paiement en retard. */
  paymentHint?: { overdueCount: number; overdueAmount: string };
};

export type MonthlyCollections = {
  year: number;
  points: MonthlyCollectionPoint[];
  /** Total de l'année, string décimale. */
  total: string;
  totalCents: bigint;
};

export type DashboardRecentClient = {
  id: string;
  name: string;
  principalProjectName: string | null;
  updatedAt: string;
  /** Devis ACCEPTED cumulés de la société. */
  signed: string;
  /** Paiements PAID cumulés de la société. */
  collected: string;
};

export type DashboardAgendaItem = Pick<
  CalendarItem,
  | "id"
  | "kind"
  | "title"
  | "startsAt"
  | "endsAt"
  | "allDay"
  | "eventType"
  | "href"
  | "company"
  | "project"
  | "overdue"
>;

export type DashboardActiveProject = {
  id: string;
  name: string;
  status: ProjectStatus;
  progress: number;
  dueDate: string | null;
  nextAction: ProjectNextAction | null;
  company: { id: string; name: string };
};

export type DashboardNotificationItem = {
  id: string;
  title: string;
  href: string;
  kind: "follow_up" | "action";
  whenLabel: string;
};

export type DashboardSummary = {
  /** Actions du jour (liste Opérations, plafonnée par OPERATIONS_LIMITS.today). */
  priorityActionCount: number;
  /** Rendez-vous réels du jour (CalendarEvent) ; hors visites terrain, relances, tâches. */
  agendaCount: number;
  quotesToFollowCount: number;
};

export type DashboardHome = {
  generatedAt: string;
  finance: DashboardFinance;
  waitingQuotes: DashboardWaitingQuotes;
  activeProjects: DashboardActiveProjects;
  urgentFollowUps: DashboardUrgentFollowUps;
  monthlyCollections: MonthlyCollections;
  availableCollectionYears: number[];
  recentClients: DashboardRecentClient[];
  upcomingAgenda: DashboardAgendaItem[];
  priorityActions: WorkAction[];
  activeProjectsList: DashboardActiveProject[];
  recentActivity: RecentActivityItem[];
  tour: TodayTour | null;
  insight: DailyInsight;
  notificationItems: DashboardNotificationItem[];
  summary: DashboardSummary;
};

function yearRange(year: number) {
  return {
    gte: fromParisDateTime(year, 1, 1, 0, 0, 0, 0),
    lt: fromParisDateTime(year + 1, 1, 1, 0, 0, 0, 0),
  };
}

/** Caller must authenticate. Encaissements PAID de l'année civile Paris, par mois de `paidAt`. */
export async function loadMonthlyCollections(year: number): Promise<MonthlyCollections> {
  if (!Number.isInteger(year) || year < 1970 || year > 9999) {
    throw new Error(`Année invalide: ${year}`);
  }

  const payments = await prisma.payment.findMany({
    where: { status: "PAID", paidAt: yearRange(year) },
    select: { amount: true, paidAt: true },
  });

  const points = buildMonthlyCollectionSeries(
    payments.flatMap((payment) =>
      payment.paidAt ? [{ amount: payment.amount.toString(), paidAt: payment.paidAt }] : [],
    ),
    year,
  );
  const totalCents = points.reduce((sum, point) => sum + point.cents, BigInt(0));

  return { year, points, total: centsToMoneyString(totalCents), totalCents };
}

async function loadAvailableCollectionYears(currentYear: number): Promise<number[]> {
  const rows = await prisma.payment.findMany({
    where: { status: "PAID", paidAt: { not: null } },
    select: { paidAt: true },
  });
  const years = new Set<number>([currentYear]);
  for (const row of rows) {
    if (row.paidAt) {
      years.add(parisParts(row.paidAt).year);
    }
  }
  return [...years].sort((left, right) => right - left);
}

async function loadWaitingQuotes(now: Date): Promise<DashboardWaitingQuotes> {
  const quotes = await prisma.quote.findMany({
    where: { status: { in: [...WAITING_QUOTE_STATUSES] } },
    select: { amountIncTax: true, sentAt: true },
  });

  let totalCents = BigInt(0);
  let oldest: Date | null = null;
  for (const quote of quotes) {
    totalCents += parseMoneyToCents(quote.amountIncTax.toString());
    if (quote.sentAt && (!oldest || quote.sentAt.getTime() < oldest.getTime())) {
      oldest = quote.sentAt;
    }
  }

  return {
    count: quotes.length,
    totalAmount: centsToMoneyString(totalCents),
    oldestDays: oldest ? civilDaysSinceParis(oldest, now) : null,
  };
}

async function loadActiveProjectCounts(now: Date): Promise<DashboardActiveProjects> {
  const [count, inDevelopmentCount] = await Promise.all([
    prisma.project.count({ where: { status: { in: [...IN_PROGRESS_PROJECT_STATUSES] } } }),
    prisma.project.count({
      where: { status: "ACTIVE", startDate: { not: null, lte: endOfToday(now) } },
    }),
  ]);
  return { count, inDevelopmentCount };
}

async function loadActiveProjectsList(now: Date): Promise<DashboardActiveProject[]> {
  const projects = await prisma.project.findMany({
    where: { status: { in: [...IN_PROGRESS_PROJECT_STATUSES] } },
    orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      status: true,
      dueDate: true,
      company: { select: { id: true, name: true } },
      tasks: {
        where: { status: { in: [...OPEN_TASK_STATUSES] } },
        orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { priority: "desc" }, { id: "asc" }],
        take: 1,
        select: { id: true, title: true, status: true, dueAt: true, priority: true },
      },
      _count: { select: { tasks: { where: { status: { not: "CANCELED" } } } } },
    },
  });

  const selected = projects.map((project) => ({
    id: project.id,
    name: project.name,
    status: project.status,
    taskCount: project._count.tasks,
    dueDate: project.dueDate?.toISOString() ?? null,
    nextAction: nextProjectAction(project.tasks, now),
    company: project.company,
  })).sort((left, right) => {
    if (left.nextAction && right.nextAction) {
      return compareProjectActions(left.nextAction, right.nextAction);
    }
    return Number(right.nextAction !== null) - Number(left.nextAction !== null);
  }).slice(0, ACTIVE_PROJECT_LIMIT);
  if (selected.length === 0) return [];

  const completed = await prisma.task.groupBy({
    by: ["projectId"],
    where: { projectId: { in: selected.map(({ id }) => id) }, status: "DONE" },
    _count: { _all: true },
  });
  const doneByProject = new Map(completed.map(({ projectId, _count }) => [projectId, _count._all]));
  return selected.map(({ taskCount, ...project }) => ({
    ...project,
    progress: taskCount ? Math.min(100, Math.round((doneByProject.get(project.id) ?? 0) / taskCount * 100)) : 0,
  }));
}

async function loadRecentClients(now: Date): Promise<DashboardRecentClient[]> {
  const companies = await prisma.company.findMany({
    where: { lifecycleStatus: "CLIENT" },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: RECENT_CLIENT_LIMIT,
    select: {
      id: true,
      name: true,
      updatedAt: true,
      projects: {
        select: {
          id: true,
          name: true,
          status: true,
          createdAt: true,
          updatedAt: true,
          startDate: true,
          completedAt: true,
        },
      },
      maintenanceContracts: {
        select: { status: true, startDate: true, projectId: true },
      },
    },
  });

  if (companies.length === 0) {
    return [];
  }

  const companyIds = companies.map((company) => company.id);
  const [signedRows, collectedRows] = await Promise.all([
    prisma.quote.groupBy({
      by: ["companyId"],
      where: { companyId: { in: companyIds }, status: "ACCEPTED" },
      _sum: { amountIncTax: true },
    }),
    prisma.payment.groupBy({
      by: ["companyId"],
      where: { companyId: { in: companyIds }, status: "PAID" },
      _sum: { amount: true },
    }),
  ]);

  const signedByCompany = new Map(
    signedRows.map((row) => [row.companyId, row._sum.amountIncTax?.toString() ?? ZERO_MONEY]),
  );
  const collectedByCompany = new Map(
    collectedRows.map((row) => [row.companyId, row._sum.amount?.toString() ?? ZERO_MONEY]),
  );

  return companies.map((company) => {
    const principal = selectPrincipalProject(company.projects, company.maintenanceContracts, { now });
    return {
      id: company.id,
      name: company.name,
      principalProjectName: principal?.project.name ?? null,
      updatedAt: company.updatedAt.toISOString(),
      signed: signedByCompany.get(company.id) ?? ZERO_MONEY,
      collected: collectedByCompany.get(company.id) ?? ZERO_MONEY,
    };
  });
}

async function loadOverdueQuoteFollowUpCount(now: Date) {
  return prisma.followUp.count({
    where: {
      status: "PENDING",
      dueAt: { lt: startOfToday(now) },
      opportunity: { quotes: { some: { status: { in: [...WAITING_QUOTE_STATUSES] } } } },
    },
  });
}

async function loadAgendaWindow(now: Date): Promise<CalendarItem[]> {
  const parts = parisParts(now);
  const last = addCivilDays(parts.year, parts.month, parts.day, AGENDA_DAYS - 1);
  const rangeEnd = endOfParisDay(fromParisDateTime(last.year, last.month, last.day, 12));
  return loadCalendarItems(startOfToday(now), rangeEnd, now);
}

function toAgendaItem(item: CalendarItem): DashboardAgendaItem {
  return {
    id: item.id,
    kind: item.kind,
    title: item.title,
    startsAt: item.startsAt,
    endsAt: item.endsAt,
    allDay: item.allDay,
    eventType: item.eventType,
    href: item.href,
    company: item.company,
    project: item.project,
    overdue: item.overdue,
  };
}

/** Relances en retard + actions du jour, sans doublon, plafonné. */
function buildNotificationItems(
  overdue: readonly {
    id: string;
    title: string;
    companyId: string;
    companyName: string;
    whenLabel: string;
  }[],
  actions: readonly WorkAction[],
): DashboardNotificationItem[] {
  const items: DashboardNotificationItem[] = [];
  const seen = new Set<string>();
  const push = (item: DashboardNotificationItem) => {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      items.push(item);
    }
  };

  for (const followUp of overdue) {
    push({
      id: `follow-up:${followUp.id}`,
      title: `${followUp.companyName} — ${followUp.title}`,
      href: `/entreprises/${followUp.companyId}`,
      kind: "follow_up",
      whenLabel: followUp.whenLabel,
    });
  }

  for (const action of actions) {
    push({
      id: action.id,
      title: `${action.companyName} — ${action.title}`,
      href: `/entreprises/${action.companyId}`,
      kind: action.kind === "follow_up" ? "follow_up" : "action",
      whenLabel: action.whenLabel,
    });
  }

  return items.slice(0, NOTIFICATION_LIMIT);
}

/**
 * Notifications du header (relances en retard + actions du jour). Lecture seule, authentifiée.
 * Même source et même plafond que `DashboardHome.notificationItems`.
 */
export async function loadNotificationItems(
  now: Date = new Date(),
): Promise<DashboardNotificationItem[]> {
  await requireAuthenticatedUser();

  const operations = await loadOperationsDashboard(now);
  return buildNotificationItems(operations.followUps.overdue, operations.today);
}

/**
 * Données de l'accueil « Aujourd'hui ». Lecture seule, authentifiée.
 * Aucun montant ni compteur inventé : tout vient de PostgreSQL via les loaders existants.
 */
export async function loadDashboardHome(
  now: Date = new Date(),
  options: LoadDashboardHomeOptions = {},
): Promise<DashboardHome> {
  await requireAuthenticatedUser();
  return loadDashboardHomeData(now, options);
}

/**
 * Même composition que l'accueil, sans redirection.
 * L'appelant doit déjà avoir authentifié l'acteur.
 */
export async function loadDashboardHomeData(
  now: Date = new Date(),
  options: LoadDashboardHomeOptions = {},
): Promise<DashboardHome> {
  const currentYear = parisParts(now).year;
  const includeSecondary = options.includeSecondaryModules !== false;
  const year = options.collectionYear ?? currentYear;

  const corePromise = Promise.all([
    loadFinanceSnapshot({}, now),
    loadOperationsDashboard(now),
    loadWaitingQuotes(now),
    loadActiveProjectCounts(now),
    loadAgendaWindow(now),
    loadOverdueQuoteFollowUpCount(now),
  ]);

  type SecondaryBundle = [
    DashboardActiveProject[],
    DashboardRecentClient[],
    RecentActivityItem[],
    TodayTour | null,
    MonthlyCollections,
    number[],
  ];

  const emptySecondary = (): SecondaryBundle => [
    [],
    [],
    [],
    null,
    { year, points: [], total: ZERO_MONEY, totalCents: BigInt(0) },
    [currentYear],
  ];

  const secondaryPromise: Promise<SecondaryBundle> = includeSecondary
    ? Promise.all([
        loadActiveProjectsList(now),
        loadRecentClients(now),
        loadRecentActivity(RECENT_ACTIVITY_LIMIT),
        loadTodayTour(now),
        loadMonthlyCollections(year),
        loadAvailableCollectionYears(currentYear),
      ])
    : Promise.resolve(emptySecondary());

  const [
    [finance, operations, waitingQuotes, activeProjects, agendaWindow, overdueQuoteFollowUps],
    [
      activeProjectsList,
      recentClients,
      recentActivity,
      tour,
      monthlyCollections,
      availableCollectionYears,
    ],
  ] = await Promise.all([corePromise, secondaryPromise]);

  const years = availableCollectionYears.includes(year)
    ? availableCollectionYears
    : [...availableCollectionYears, year].sort((left, right) => right - left);

  const priorityActionCount = operations.today.length;
  const agendaCount = countTodayAppointments(agendaWindow, now);
  const surfacedTaskIds = new Set(
    activeProjectsList.flatMap(({ nextAction }) => (nextAction ? [nextAction.id] : [])),
  );

  const urgentFollowUps: DashboardUrgentFollowUps = {
    count: operations.kpis.overdueFollowUps,
    quoteCount: Math.min(overdueQuoteFollowUps, operations.kpis.overdueFollowUps),
    todayCount: operations.kpis.todayFollowUps,
    ...(finance.overdueCount > 0
      ? { paymentHint: { overdueCount: finance.overdueCount, overdueAmount: finance.overdue } }
      : {}),
  };

  const insight = buildDailyInsight({
    overdueFollowUps: urgentFollowUps.count,
    todayFollowUps: urgentFollowUps.todayCount,
    waitingQuotesOldestDays: waitingQuotes.oldestDays,
    todayAgendaCount: agendaCount,
    priorityActionCount,
    waitingQuotesCount: waitingQuotes.count,
  });

  return {
    generatedAt: now.toISOString(),
    finance: {
      collected: finance.collected,
      signedUncollected: finance.signedUncollected,
      signed: finance.signed,
      scheduled: finance.scheduled,
    },
    waitingQuotes,
    activeProjects,
    urgentFollowUps,
    monthlyCollections,
    availableCollectionYears: years,
    recentClients,
    upcomingAgenda: pickUpcomingHomeAgenda(agendaWindow, surfacedTaskIds, now, AGENDA_LIMIT).map(
      toAgendaItem,
    ),
    priorityActions: operations.today.slice(0, PRIORITY_ACTION_LIMIT),
    activeProjectsList,
    recentActivity,
    tour,
    insight,
    notificationItems: buildNotificationItems(operations.followUps.overdue, operations.today),
    summary: {
      priorityActionCount,
      agendaCount,
      quotesToFollowCount: waitingQuotes.count,
    },
  };
}
