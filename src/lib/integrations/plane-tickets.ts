import type { PlaneStatus, PlaneWorkItem } from "./plane-mapping";

/** Statuts affichés sur l'accueil et la fiche projet (Intake exclu). */
export const PLANE_BOARD_STATUSES = [
  "Ready for Agent",
  "In Progress",
  "In Review",
] as const satisfies readonly PlaneStatus[];

export type PlaneBoardStatus = (typeof PLANE_BOARD_STATUSES)[number];

export type PlanePullRequestLink = {
  number: number;
  title: string;
  url: string;
  branch: string;
  draft: boolean;
};

export type PlaneTicketView = {
  key: string;
  title: string;
  url: string;
  status: PlaneBoardStatus;
  priority: PlaneWorkItem["priority"];
  projectId: string;
  updatedAt: string | null;
  pullRequest: PlanePullRequestLink | null;
};

const PRIORITY_RANK: Record<PlaneWorkItem["priority"], number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
  none: 4,
};

export function isPlaneBoardStatus(
  status: PlaneStatus | null,
): status is PlaneBoardStatus {
  return (
    status !== null &&
    (PLANE_BOARD_STATUSES as readonly PlaneStatus[]).includes(status)
  );
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Une PR référence un ticket Plane par sa clé (`VTOS-12`) dans son titre ou le
 * nom de sa branche (`cursor/vtos-12-…`). La clé doit être délimitée pour ne
 * pas confondre `VTOS-1` et `VTOS-12`.
 */
export function pullRequestMentionsTicket(
  pull: Pick<PlanePullRequestLink, "title" | "branch">,
  key: string,
) {
  const pattern = new RegExp(
    `(?<![A-Za-z0-9])${escapeRegExp(key)}(?![A-Za-z0-9])`,
    "i",
  );
  return pattern.test(pull.title) || pattern.test(pull.branch);
}

export function findPullRequestForTicket(
  key: string,
  pulls: readonly PlanePullRequestLink[],
): PlanePullRequestLink | null {
  return pulls.find((pull) => pullRequestMentionsTicket(pull, key)) ?? null;
}

/**
 * Garde les tickets Ready for Agent / In Progress / In Review, triés par
 * avancement (In Review en tête) puis priorité, puis mise à jour récente.
 */
export function buildPlaneTicketViews(
  items: readonly PlaneWorkItem[],
  pulls: readonly PlanePullRequestLink[] = [],
): PlaneTicketView[] {
  const views: PlaneTicketView[] = [];

  for (const item of items) {
    if (!isPlaneBoardStatus(item.status)) {
      continue;
    }

    views.push({
      key: item.key,
      title: item.title,
      url: item.url,
      status: item.status,
      priority: item.priority,
      projectId: item.projectId,
      updatedAt: item.updatedAt,
      pullRequest: findPullRequestForTicket(item.key, pulls),
    });
  }

  return views.sort(compareTickets);
}

const STATUS_RANK: Record<PlaneBoardStatus, number> = {
  "In Review": 0,
  "In Progress": 1,
  "Ready for Agent": 2,
};

function compareTickets(a: PlaneTicketView, b: PlaneTicketView) {
  return (
    STATUS_RANK[a.status] - STATUS_RANK[b.status] ||
    PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
    (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "") ||
    a.key.localeCompare(b.key, "en", { numeric: true })
  );
}

export const PLANE_STATUS_LABELS: Record<PlaneBoardStatus, string> = {
  "Ready for Agent": "Prêt pour agent",
  "In Progress": "En cours",
  "In Review": "En review",
};
