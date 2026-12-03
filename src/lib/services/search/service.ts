import "server-only";

import type { SessionUser } from "@/lib/auth/types";
import type { SearchResults } from "@/lib/crm/search";
import {
  loadMatchingProjects,
  type ProjectSearchHit,
  type ProjectSearchStore,
} from "@/lib/queries/project-search";

export type SearchWorkspaceInput = {
  actor: SessionUser;
  query: string;
};

/**
 * Workspace search (companies, contacts, projects, opportunities, documents).
 * READ only — no redirect. Same hits as `searchGlobal` (hrefs kept for UI).
 * `actor` is required (auth happens upstream); V1 queries are not user-scoped.
 */
export async function searchWorkspace({
  actor,
  query,
}: SearchWorkspaceInput): Promise<SearchResults> {
  if (!actor.id) {
    throw new Error("Acteur requis.");
  }

  const { loadSearchWorkspace } = await import("@/lib/queries/search");
  return loadSearchWorkspace(query);
}

export type ProjectSearchResult =
  | { status: "none"; projects: [] }
  | { status: "unique"; projects: [ProjectSearchHit] }
  | { status: "ambiguous"; projects: ProjectSearchHit[] };

/** Read-only lookup for a workflow that needs the user to confirm a project. */
export async function searchProjects(
  { actor, query }: SearchWorkspaceInput,
  { store }: { store?: ProjectSearchStore } = {},
): Promise<ProjectSearchResult> {
  if (!actor.id) {
    throw new Error("Acteur requis.");
  }

  const projects = await loadMatchingProjects(query, { store });
  if (projects.length === 0) {
    return { status: "none", projects: [] };
  }
  if (projects.length === 1) {
    return { status: "unique", projects: [projects[0]] };
  }
  return { status: "ambiguous", projects };
}

export const SearchService = {
  searchWorkspace,
  searchProjects,
};
