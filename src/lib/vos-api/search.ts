import "server-only";

import { z } from "zod";
import type { SessionUser } from "@/lib/auth/types";
import { isSearchableQuery, normalizeSearchQuery } from "@/lib/crm/search";
import { fieldErrorsFromZod } from "@/lib/services/_shared/result";
import { loadMatchingProjects } from "@/lib/queries/project-search";
import { SearchService } from "@/lib/services/search/service";
import { authorizeVosActor, type ApiGrant, type VosPrincipal } from "./access";
import { fromService, vosFailure, vosSuccess, type VosResult } from "./http";

const searchQuerySchema = z.object({
  q: z.string().trim().min(2, "Saisissez au moins 2 caractères.").max(80),
});

export type VosProjectCandidate = {
  id: string;
  name: string;
  company: { id: string; name: string };
};

export type VosProjectSearch = {
  query: string;
  status: "none" | "unique" | "ambiguous";
  selectionRequired: boolean;
  projects: VosProjectCandidate[];
};

type SearchDeps = NonNullable<Parameters<typeof SearchService.searchProjects>[1]>;

export function scopeProjectCandidates(
  projects: readonly VosProjectCandidate[],
  principal: VosPrincipal,
): VosProjectCandidate[] {
  if (principal.kind === "user") {
    return [...projects];
  }
  const allowed = new Set(principal.grant.projectIds);
  return projects.filter((project) => allowed.has(project.id));
}

export async function searchProjectsForApi(
  input: { actor: SessionUser | null; query: string; grant?: ApiGrant | null },
  deps?: SearchDeps,
): Promise<VosResult<VosProjectSearch>> {
  const auth = authorizeVosActor(input.actor, "projects.search", input.grant);
  if (!auth.ok) {
    return fromService(auth);
  }

  const query = normalizeSearchQuery(input.query);
  const parsed = searchQuerySchema.safeParse({ q: query });
  if (!parsed.success || !isSearchableQuery(query)) {
    return vosFailure(
      "VALIDATION",
      "Saisissez au moins 2 caractères.",
      parsed.success ? { q: ["Saisissez au moins 2 caractères."] } : fieldErrorsFromZod(parsed.error),
    );
  }

  if (auth.data.kind === "integration" && auth.data.grant.projectIds.length === 0) {
    return vosSuccess({ query, status: "none", selectionRequired: false, projects: [] });
  }

  const hits =
    auth.data.kind === "user"
      ? (await SearchService.searchProjects({ actor: auth.data.user, query }, deps)).projects
      : await loadMatchingProjects(query, { store: deps?.store });
  const projects = scopeProjectCandidates(
    hits.map((project) => ({
      id: project.id,
      name: project.name,
      company: { id: project.company.id, name: project.company.name },
    })),
    auth.data,
  );
  const status = projects.length === 0 ? "none" : projects.length === 1 ? "unique" : "ambiguous";

  return vosSuccess({
    query,
    status,
    selectionRequired: status === "ambiguous",
    projects,
  });
}
