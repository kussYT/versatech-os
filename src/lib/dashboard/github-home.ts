import type { GitHubCiState } from "@/lib/integrations/github-pulls";

export type GitHubHomeRepoInput = {
  live: "ok" | "unconfigured" | "error";
  commits: Array<{
    shortSha: string;
    message: string;
    url: string;
    author: string | null;
    committedAt: string;
  }>;
  pullRequests: Array<{ ci: { state: GitHubCiState } }>;
  pullRequestsError: string | null;
  owner: string;
  name: string;
};

export type GitHubHomeInput = {
  configured: boolean;
  items: GitHubHomeRepoInput[];
};

export type GitHubHomeCommit = {
  shortSha: string;
  message: string;
  url: string;
  author: string | null;
  committedAt: string;
  repository: string;
};

export type GitHubHomeStatus = "ok" | "unconfigured" | "error" | "empty";

export type GitHubHomeSummary = {
  status: GitHubHomeStatus;
  repositoryCount: number;
  liveRepositoryCount: number;
  failedRepositoryCount: number;
  openPullRequests: number;
  ci: GitHubCiState;
  lastCommit: GitHubHomeCommit | null;
};

export const EMPTY_GITHUB_HOME: GitHubHomeSummary = {
  status: "empty",
  repositoryCount: 0,
  liveRepositoryCount: 0,
  failedRepositoryCount: 0,
  openPullRequests: 0,
  ci: "none",
  lastCommit: null,
};

export const ERROR_GITHUB_HOME: GitHubHomeSummary = {
  ...EMPTY_GITHUB_HOME,
  status: "error",
};

export function aggregateCiState(states: GitHubCiState[]): GitHubCiState {
  if (states.length === 0) return "none";
  if (states.includes("failure")) return "failure";
  if (states.includes("pending")) return "pending";
  if (states.includes("unknown")) return "unknown";
  if (states.every((state) => state === "none")) return "none";
  return "success";
}

export function summarizeGitHubHome(input: GitHubHomeInput): GitHubHomeSummary {
  const repositoryCount = input.items.length;
  if (repositoryCount === 0) {
    return { ...EMPTY_GITHUB_HOME, status: input.configured ? "empty" : "unconfigured" };
  }

  const live = input.items.filter((item) => item.live === "ok");
  const failedRepositoryCount = input.items.filter((item) => item.live === "error").length;
  const pullRequests = live.flatMap((item) => item.pullRequests);
  const ciStates = pullRequests.map((pr) => pr.ci.state);
  if (live.some((item) => item.pullRequestsError)) {
    ciStates.push("unknown");
  }

  let lastCommit: GitHubHomeCommit | null = null;
  for (const item of live) {
    for (const commit of item.commits) {
      const time = Date.parse(commit.committedAt);
      if (Number.isNaN(time)) continue;
      if (!lastCommit || time > Date.parse(lastCommit.committedAt)) {
        lastCommit = { ...commit, repository: `${item.owner}/${item.name}` };
      }
    }
  }

  const status: GitHubHomeStatus = !input.configured
    ? "unconfigured"
    : live.length === 0
      ? "error"
      : "ok";

  return {
    status,
    repositoryCount,
    liveRepositoryCount: live.length,
    failedRepositoryCount,
    openPullRequests: pullRequests.length,
    ci: aggregateCiState(ciStates),
    lastCommit,
  };
}
