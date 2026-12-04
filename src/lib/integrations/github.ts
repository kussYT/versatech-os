import "server-only";

import {
  resolvePlaneTicket,
  summarizeCi,
  summarizeReviews,
  unknownCiSummary,
  type GitHubCheckRunInput,
  type GitHubCombinedStatusInput,
  type GitHubPullRequest,
  type GitHubReviewInput,
} from "@/lib/integrations/github-pulls";
import type { GitHubRepositoryCandidate } from "@/lib/integrations/github-repo-match";
import type { PlanePullRequestLink } from "@/lib/integrations/plane-tickets";
import { logServerError } from "@/lib/observability/log-error";

const GITHUB_API_BASE = "https://api.github.com";
const GITHUB_API_VERSION = "2022-11-28";
const REQUEST_TIMEOUT_MS = 8_000;
const COMMIT_PAGE_SIZE = 8;
const PULL_REQUEST_PAGE_SIZE = 10;
const ACCESSIBLE_REPOSITORY_PAGES = 3;

export type {
  GitHubCiState,
  GitHubCiSummary,
  GitHubPullRequest,
  GitHubReviewSummary,
  PlaneTicketRef,
} from "@/lib/integrations/github-pulls";

export type GitHubCommit = {
  sha: string;
  shortSha: string;
  message: string;
  author: string | null;
  committedAt: string;
  url: string;
};

export type GitHubRepositoryInfo = {
  owner: string;
  name: string;
  url: string;
  defaultBranch: string;
  externalId: string;
  lastActivityAt: string | null;
};

export type GitHubErrorCode =
  | "unconfigured"
  | "not_found"
  | "forbidden"
  | "unauthorized"
  | "unavailable";

export type GitHubFetchError = {
  code: GitHubErrorCode;
  message: string;
};

export type GitHubFetchResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: GitHubFetchError };

type GitHubRepoResponse = {
  id: number;
  name: string;
  html_url: string;
  default_branch: string;
  description?: string | null;
  private?: boolean;
  archived?: boolean;
  pushed_at: string | null;
  updated_at: string | null;
  owner: {
    login: string;
  };
};

type GitHubCommitResponse = {
  sha: string;
  html_url: string;
  commit: {
    message: string;
    author: { name: string | null; date: string } | null;
    committer: { name: string | null; date: string } | null;
  };
  author: { login: string } | null;
};

type GitHubPullResponse = {
  number: number;
  title: string;
  html_url: string;
  draft?: boolean;
  updated_at: string;
  user: { login: string } | null;
  head: { sha: string; ref: string };
};

type GitHubCheckRunsResponse = {
  check_runs: GitHubCheckRunInput[];
};

export function getGitHubToken(): string | null {
  const token = process.env.GITHUB_TOKEN?.trim();
  return token ? token : null;
}

export function isGitHubConfigured() {
  return getGitHubToken() !== null;
}

export async function fetchGitHubRepository(
  owner: string,
  name: string,
): Promise<GitHubFetchResult<GitHubRepositoryInfo>> {
  const result = await githubGet<GitHubRepoResponse>(repoPath(owner, name));
  if (!result.ok) {
    return result;
  }

  return { ok: true, data: mapRepository(result.data) };
}

/**
 * Dépôts accessibles avec le jeton (lecture seule), pour suggérer un rattachement.
 * Les pages au-delà de la première sont facultatives : leur échec n'invalide pas la liste.
 */
export async function listAccessibleGitHubRepositories(): Promise<
  GitHubFetchResult<GitHubRepositoryCandidate[]>
> {
  const pages = await Promise.all(
    Array.from({ length: ACCESSIBLE_REPOSITORY_PAGES }, (_, index) =>
      githubGet<GitHubRepoResponse[]>(
        `/user/repos?per_page=100&page=${index + 1}&sort=pushed&direction=desc&affiliation=owner,collaborator,organization_member`,
      ),
    ),
  );

  const first = pages[0];
  if (!first.ok) {
    return first;
  }

  const repositories = pages.flatMap((page) => (page.ok ? page.data : []));
  return {
    ok: true,
    data: repositories.map((repository) => ({
      owner: repository.owner.login,
      name: repository.name,
      url: repository.html_url,
      description: repository.description ?? null,
      isPrivate: repository.private === true,
      archived: repository.archived === true,
      pushedAt: repository.pushed_at ?? repository.updated_at,
    })),
  };
}

export async function fetchGitHubRepositoryActivity(
  owner: string,
  name: string,
): Promise<
  GitHubFetchResult<{
    repository: GitHubRepositoryInfo;
    commits: GitHubCommit[];
    pullRequests: GitHubPullRequest[];
    pullRequestsError: string | null;
  }>
> {
  const repository = await fetchGitHubRepository(owner, name);
  if (!repository.ok) {
    return repository;
  }

  const base = repoPath(repository.data.owner, repository.data.name);
  const commitsPath = `${base}/commits?sha=${encodeURIComponent(repository.data.defaultBranch)}&per_page=${COMMIT_PAGE_SIZE}`;
  const [commits, pullRequests] = await Promise.all([
    githubGet<GitHubCommitResponse[]>(commitsPath),
    fetchOpenPullRequests(repository.data.owner, repository.data.name),
  ]);

  return {
    ok: true,
    data: {
      repository: repository.data,
      commits: commits.ok ? commits.data.map(mapCommit) : [],
      pullRequests: pullRequests.ok ? pullRequests.data : [],
      pullRequestsError: pullRequests.ok ? null : pullRequests.error.message,
    },
  };
}

export async function fetchOpenPullRequests(
  owner: string,
  name: string,
): Promise<GitHubFetchResult<GitHubPullRequest[]>> {
  const base = repoPath(owner, name);
  const pulls = await githubGet<GitHubPullResponse[]>(
    `${base}/pulls?state=open&sort=updated&direction=desc&per_page=${PULL_REQUEST_PAGE_SIZE}`,
  );
  if (!pulls.ok) {
    return pulls;
  }

  const workspaceSlug = process.env.PLANE_WORKSPACE_SLUG;
  const detailed = await Promise.all(
    pulls.data.map(async (pull): Promise<GitHubPullRequest> => {
      const sha = encodeURIComponent(pull.head.sha);
      const [checkRuns, combined, reviews] = await Promise.all([
        githubGet<GitHubCheckRunsResponse>(`${base}/commits/${sha}/check-runs?per_page=100`),
        githubGet<GitHubCombinedStatusInput>(`${base}/commits/${sha}/status`),
        githubGet<GitHubReviewInput[]>(`${base}/pulls/${pull.number}/reviews?per_page=100`),
      ]);

      return {
        number: pull.number,
        title: pull.title,
        url: pull.html_url,
        draft: pull.draft === true,
        author: pull.user?.login ?? null,
        branch: pull.head.ref,
        updatedAt: pull.updated_at,
        ci:
          checkRuns.ok && combined.ok
            ? summarizeCi(checkRuns.data.check_runs ?? [], combined.data)
            : unknownCiSummary(),
        reviews: reviews.ok ? summarizeReviews(reviews.data) : null,
        plane: resolvePlaneTicket(pull.title, pull.head.ref, workspaceSlug),
      };
    }),
  );

  return { ok: true, data: detailed };
}

/**
 * Liste légère des PR ouvertes (sans CI ni reviews) pour relier tickets Plane
 * et PR : une seule requête GitHub par dépôt.
 */
export async function fetchOpenPullRequestLinks(
  owner: string,
  name: string,
): Promise<GitHubFetchResult<PlanePullRequestLink[]>> {
  const pulls = await githubGet<GitHubPullResponse[]>(
    `${repoPath(owner, name)}/pulls?state=open&sort=updated&direction=desc&per_page=100`,
  );
  if (!pulls.ok) {
    return pulls;
  }

  return {
    ok: true,
    data: pulls.data.map((pull) => ({
      number: pull.number,
      title: pull.title,
      url: pull.html_url,
      branch: pull.head.ref,
      draft: pull.draft === true,
    })),
  };
}

function repoPath(owner: string, name: string) {
  return `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
}

async function githubGet<T>(path: string): Promise<GitHubFetchResult<T>> {
  const token = getGitHubToken();
  if (!token) {
    return {
      ok: false,
      error: {
        code: "unconfigured",
        message: "GitHub n'est pas configuré sur le serveur.",
      },
    };
  }

  try {
    const response = await fetch(`${GITHUB_API_BASE}${path}`, {
      method: "GET",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "X-GitHub-Api-Version": GITHUB_API_VERSION,
        "User-Agent": "VersaTech-OS",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (response.status === 404) {
      return {
        ok: false,
        error: {
          code: "not_found",
          message: "Repository introuvable ou inaccessible avec le jeton actuel.",
        },
      };
    }

    if (response.status === 401) {
      return {
        ok: false,
        error: {
          code: "unauthorized",
          message: "Le jeton GitHub est invalide.",
        },
      };
    }

    if (response.status === 403) {
      return {
        ok: false,
        error: {
          code: "forbidden",
          message: "Accès GitHub refusé ou quota API atteint.",
        },
      };
    }

    if (!response.ok) {
      return {
        ok: false,
        error: {
          code: "unavailable",
          message: "GitHub est temporairement indisponible.",
        },
      };
    }

    return { ok: true, data: (await response.json()) as T };
  } catch (error) {
    logServerError("github", error);
    return {
      ok: false,
      error: {
        code: "unavailable",
        message: "Impossible de joindre l'API GitHub.",
      },
    };
  }
}

function mapRepository(payload: GitHubRepoResponse): GitHubRepositoryInfo {
  return {
    owner: payload.owner.login,
    name: payload.name,
    url: payload.html_url,
    defaultBranch: payload.default_branch || "main",
    externalId: String(payload.id),
    lastActivityAt: payload.pushed_at ?? payload.updated_at,
  };
}

function mapCommit(payload: GitHubCommitResponse): GitHubCommit {
  const message = payload.commit.message.split("\n")[0]?.trim() || "Commit";
  const committedAt =
    payload.commit.committer?.date ?? payload.commit.author?.date ?? new Date().toISOString();

  return {
    sha: payload.sha,
    shortSha: payload.sha.slice(0, 7),
    message,
    author: payload.commit.author?.name ?? payload.author?.login ?? null,
    committedAt,
    url: payload.html_url,
  };
}
