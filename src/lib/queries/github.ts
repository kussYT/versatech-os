import "server-only";

import { requireAuthenticatedUser } from "@/lib/auth/dal";

import {
  fetchGitHubRepositoryActivity,
  isGitHubConfigured,
  listAccessibleGitHubRepositories,
  type GitHubCommit,
  type GitHubPullRequest,
} from "@/lib/integrations/github";
import {
  suggestRepositories,
  type RepositorySuggestions,
} from "@/lib/integrations/github-repo-match";
import { prisma } from "@/lib/db/prisma";
import { logServerError } from "@/lib/observability/log-error";

export type LinkedRepository = {
  id: string;
  owner: string;
  name: string;
  url: string;
  defaultBranch: string;
};

export type GitHubRepositorySnapshot = LinkedRepository & {
  lastActivityAt: string | null;
  commits: GitHubCommit[];
  pullRequests: GitHubPullRequest[];
  pullRequestsError: string | null;
  live: "ok" | "unconfigured" | "error";
  errorMessage: string | null;
};

export type GitHubProjectSnapshot = {
  configured: boolean;
  repositories: GitHubRepositorySnapshot[];
};

export type GitHubOverviewItem = GitHubRepositorySnapshot & {
  project: {
    id: string;
    name: string;
    companyName: string;
  };
};

export type GitHubOverview = {
  configured: boolean;
  items: GitHubOverviewItem[];
};

export async function getGitHubProjectSnapshot(
  repositories: LinkedRepository[],
): Promise<GitHubProjectSnapshot> {
  await requireAuthenticatedUser();
  const configured = isGitHubConfigured();
  const snapshots = await Promise.all(
    repositories.map((repository) => loadRepositorySnapshot(repository, configured)),
  );

  return { configured, repositories: snapshots };
}

/**
 * Suggestions de dépôts pour un projet sans repository. Ne lève jamais et n'écrit rien :
 * le rattachement passe par l'action d'association explicite.
 */
export async function getProjectRepositorySuggestions(project: {
  name: string;
  companyName: string;
  linkedRepositoryCount: number;
}): Promise<RepositorySuggestions> {
  await requireAuthenticatedUser();
  const empty: RepositorySuggestions = { suggestions: [], needsChoice: false };
  if (project.linkedRepositoryCount > 0 || !isGitHubConfigured()) {
    return empty;
  }

  try {
    const [accessible, linked] = await Promise.all([
      listAccessibleGitHubRepositories(),
      prisma.repository.findMany({
        where: { provider: "github" },
        select: { owner: true, name: true },
      }),
    ]);
    if (!accessible.ok) {
      return empty;
    }

    return suggestRepositories(accessible.data, {
      projectName: project.name,
      companyName: project.companyName,
      excludeFullNames: linked.map((repository) => `${repository.owner}/${repository.name}`),
    });
  } catch (error) {
    logServerError("github", error);
    return empty;
  }
}

export async function getGitHubOverview(): Promise<GitHubOverview> {
  await requireAuthenticatedUser();
  return loadGitHubOverviewData();
}

/** Même lecture que la page GitHub, sans redirection. L'appelant doit déjà avoir authentifié l'acteur. */
export async function loadGitHubOverviewData(): Promise<GitHubOverview> {
  const configured = isGitHubConfigured();
  const repositories = await prisma.repository.findMany({
    where: { provider: "github" },
    orderBy: [{ updatedAt: "desc" }, { name: "asc" }],
    include: {
      project: {
        select: {
          id: true,
          name: true,
          company: { select: { name: true } },
        },
      },
    },
  });

  const items = await Promise.all(
    repositories.map(async (repository) => {
      const snapshot = await loadRepositorySnapshot(
        {
          id: repository.id,
          owner: repository.owner,
          name: repository.name,
          url: repository.url,
          defaultBranch: repository.defaultBranch,
        },
        configured,
      );

      return {
        ...snapshot,
        project: {
          id: repository.project.id,
          name: repository.project.name,
          companyName: repository.project.company.name,
        },
      };
    }),
  );

  return { configured, items };
}

async function loadRepositorySnapshot(
  repository: LinkedRepository,
  configured: boolean,
): Promise<GitHubRepositorySnapshot> {
  if (!configured) {
    return {
      ...repository,
      lastActivityAt: null,
      commits: [],
      pullRequests: [],
      pullRequestsError: null,
      live: "unconfigured",
      errorMessage: null,
    };
  }

  const activity = await fetchGitHubRepositoryActivity(repository.owner, repository.name);
  if (!activity.ok) {
    return {
      ...repository,
      lastActivityAt: null,
      commits: [],
      pullRequests: [],
      pullRequestsError: null,
      live: "error",
      errorMessage: activity.error.message,
    };
  }

  return {
    id: repository.id,
    owner: activity.data.repository.owner,
    name: activity.data.repository.name,
    url: activity.data.repository.url,
    defaultBranch: activity.data.repository.defaultBranch,
    lastActivityAt: activity.data.repository.lastActivityAt,
    commits: activity.data.commits,
    pullRequests: activity.data.pullRequests,
    pullRequestsError: activity.data.pullRequestsError,
    live: "ok",
    errorMessage: null,
  };
}
