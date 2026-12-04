/**
 * Suggestion de dépôts GitHub pour un projet sans Repository lié.
 *
 * Logique pure (aucun appel réseau ni Prisma) : le rattachement reste une action
 * explicite de l'utilisateur via `associateGitHubRepository`.
 */

export const MAX_REPOSITORY_SUGGESTIONS = 3;
export const MIN_SUGGESTION_SCORE = 0.5;
const MIN_COMPACT_LENGTH = 4;

const STOPWORDS = new Set(["a", "au", "aux", "de", "des", "du", "d", "en", "et", "la", "le", "les", "l", "the", "projet", "repo", "repository"]);

export type GitHubRepositoryCandidate = {
  owner: string;
  name: string;
  url: string;
  description: string | null;
  isPrivate: boolean;
  archived: boolean;
  pushedAt: string | null;
};

export type SuggestionReason = "exact" | "close";

export type GitHubRepositorySuggestion = GitHubRepositoryCandidate & {
  score: number;
  reason: SuggestionReason;
};

export type RepositorySuggestionInput = {
  projectName: string;
  companyName?: string | null;
  /** Dépôts déjà rattachés à un projet (`owner/nom`, insensible à la casse) : jamais proposés. */
  excludeFullNames?: Iterable<string>;
};

export type RepositorySuggestions = {
  suggestions: GitHubRepositorySuggestion[];
  /** Plusieurs candidats : l'utilisateur doit choisir, aucun n'est présélectionné. */
  needsChoice: boolean;
};

export function tokenizeForMatch(value: string): string[] {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 0 && !STOPWORDS.has(token));
}

export function slugifyForMatch(value: string): string {
  return tokenizeForMatch(value).join("-");
}

function compact(tokens: string[]): string {
  return tokens.join("");
}

function scoreTokens(wanted: string[], repoTokens: string[]): number {
  if (wanted.length === 0 || repoTokens.length === 0) {
    return 0;
  }

  const wantedCompact = compact(wanted);
  const repoCompact = compact(repoTokens);
  if (wantedCompact === repoCompact) {
    return wanted.join("-") === repoTokens.join("-") ? 1 : 0.95;
  }

  const repoSet = new Set(repoTokens);
  const shared = new Set(wanted.filter((token) => repoSet.has(token))).size;
  const dice = (2 * shared) / (new Set(wanted).size + repoSet.size);

  let containment = 0;
  const [shorter, longer] =
    wantedCompact.length <= repoCompact.length
      ? [wantedCompact, repoCompact]
      : [repoCompact, wantedCompact];
  if (shorter.length >= MIN_COMPACT_LENGTH && longer.includes(shorter)) {
    containment = 0.6 + 0.3 * (shorter.length / longer.length);
  }

  return Math.min(0.9, Math.max(dice, containment));
}

export function scoreRepositoryName(
  projectName: string,
  companyName: string | null | undefined,
  repositoryName: string,
): number {
  const repoTokens = tokenizeForMatch(repositoryName);
  const projectTokens = tokenizeForMatch(projectName);
  const companyTokens = companyName ? tokenizeForMatch(companyName) : [];

  const projectScore = scoreTokens(projectTokens, repoTokens);
  const combinedScore =
    companyTokens.length > 0 ? scoreTokens([...companyTokens, ...projectTokens], repoTokens) : 0;

  return Math.max(projectScore, Math.min(combinedScore, 0.9));
}

export function suggestRepositories(
  candidates: readonly GitHubRepositoryCandidate[],
  input: RepositorySuggestionInput,
): RepositorySuggestions {
  const excluded = new Set(
    [...(input.excludeFullNames ?? [])].map((fullName) => fullName.toLowerCase()),
  );
  const seen = new Set<string>();
  const scored: GitHubRepositorySuggestion[] = [];

  for (const candidate of candidates) {
    const key = `${candidate.owner}/${candidate.name}`.toLowerCase();
    if (excluded.has(key) || seen.has(key)) {
      continue;
    }
    seen.add(key);

    const score = scoreRepositoryName(input.projectName, input.companyName, candidate.name);
    if (score < MIN_SUGGESTION_SCORE) {
      continue;
    }

    scored.push({ ...candidate, score, reason: score >= 0.95 ? "exact" : "close" });
  }

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      Number(a.archived) - Number(b.archived) ||
      (b.pushedAt ?? "").localeCompare(a.pushedAt ?? "") ||
      `${a.owner}/${a.name}`.localeCompare(`${b.owner}/${b.name}`),
  );

  const suggestions = scored.slice(0, MAX_REPOSITORY_SUGGESTIONS);
  return { suggestions, needsChoice: suggestions.length > 1 };
}
