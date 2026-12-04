export type GitHubCiState = "success" | "failure" | "pending" | "none" | "unknown";

export type GitHubCiSummary = {
  state: GitHubCiState;
  total: number;
  failed: number;
  pending: number;
};

export type GitHubReviewSummary = {
  approved: number;
  changesRequested: number;
  commented: number;
};

export type PlaneTicketRef = {
  identifier: string;
  url: string;
};

export type GitHubPullRequest = {
  number: number;
  title: string;
  url: string;
  draft: boolean;
  author: string | null;
  branch: string;
  updatedAt: string;
  ci: GitHubCiSummary;
  reviews: GitHubReviewSummary | null;
  plane: PlaneTicketRef | null;
};

export type GitHubCheckRunInput = {
  status: string;
  conclusion: string | null;
};

export type GitHubCombinedStatusInput = {
  state: string;
  total_count: number;
};

export type GitHubReviewInput = {
  state: string;
  user: { login: string } | null;
};

const DEFAULT_PLANE_WORKSPACE = "versatech";
const TITLE_TICKET = /(?<![A-Za-z0-9])([A-Z]{2,10})-(\d+)(?![A-Za-z0-9])/;
const BRANCH_TICKET = /(?<![A-Za-z0-9])([A-Za-z]{2,10})-(\d+)(?![A-Za-z0-9])/;

const NON_TICKET_PREFIXES = new Set(["UTF", "ISO", "SHA", "RFC", "CVE", "ES", "HTTP"]);

const FAILED_CONCLUSIONS = new Set([
  "failure",
  "timed_out",
  "cancelled",
  "action_required",
  "startup_failure",
  "stale",
]);

export function extractPlaneIdentifier(title: string, branch: string): string | null {
  return findTicket(title, TITLE_TICKET) ?? findTicket(branch, BRANCH_TICKET);
}

function findTicket(text: string, pattern: RegExp): string | null {
  const global = new RegExp(pattern.source, "g");
  for (const match of text.matchAll(global)) {
    const key = match[1].toUpperCase();
    if (!NON_TICKET_PREFIXES.has(key)) {
      return `${key}-${match[2]}`;
    }
  }
  return null;
}

export function buildPlaneTicketUrl(identifier: string, workspaceSlug?: string | null): string {
  const slug = workspaceSlug?.trim() || DEFAULT_PLANE_WORKSPACE;
  return `https://app.plane.so/${encodeURIComponent(slug)}/browse/${encodeURIComponent(identifier)}/`;
}

export function resolvePlaneTicket(
  title: string,
  branch: string,
  workspaceSlug?: string | null,
): PlaneTicketRef | null {
  const identifier = extractPlaneIdentifier(title, branch);
  if (!identifier) {
    return null;
  }

  return { identifier, url: buildPlaneTicketUrl(identifier, workspaceSlug) };
}

export function unknownCiSummary(): GitHubCiSummary {
  return { state: "unknown", total: 0, failed: 0, pending: 0 };
}

export function summarizeCi(
  checkRuns: GitHubCheckRunInput[],
  combined: GitHubCombinedStatusInput | null,
): GitHubCiSummary {
  let failed = 0;
  let pending = 0;

  for (const run of checkRuns) {
    if (run.status !== "completed") {
      pending += 1;
    } else if (run.conclusion && FAILED_CONCLUSIONS.has(run.conclusion)) {
      failed += 1;
    }
  }

  let total = checkRuns.length;
  if (combined && combined.total_count > 0) {
    total += combined.total_count;
    if (combined.state === "failure" || combined.state === "error") {
      failed += 1;
    } else if (combined.state === "pending") {
      pending += 1;
    }
  }

  if (total === 0) {
    return { state: "none", total: 0, failed: 0, pending: 0 };
  }

  const state: GitHubCiState = failed > 0 ? "failure" : pending > 0 ? "pending" : "success";
  return { state, total, failed, pending };
}

export function summarizeReviews(reviews: GitHubReviewInput[]): GitHubReviewSummary {
  const latestByUser = new Map<string, string>();
  let commented = 0;

  for (const review of reviews) {
    const login = review.user?.login;
    if (!login) {
      continue;
    }

    if (review.state === "COMMENTED") {
      commented += 1;
      continue;
    }

    if (review.state === "DISMISSED") {
      latestByUser.delete(login);
      continue;
    }

    if (review.state === "APPROVED" || review.state === "CHANGES_REQUESTED") {
      latestByUser.set(login, review.state);
    }
  }

  let approved = 0;
  let changesRequested = 0;
  for (const state of latestByUser.values()) {
    if (state === "APPROVED") {
      approved += 1;
    } else {
      changesRequested += 1;
    }
  }

  return { approved, changesRequested, commented };
}
