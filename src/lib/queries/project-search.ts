import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import {
  isSearchableQuery,
  normalizeSearchQuery,
  SEARCH_LIMIT_PER_KIND,
} from "@/lib/crm/search";

const projectSelect = {
  id: true,
  name: true,
  company: { select: { id: true, name: true } },
} satisfies Prisma.ProjectSelect;

export type ProjectSearchHit = Prisma.ProjectGetPayload<{ select: typeof projectSelect }>;

export type ProjectSearchStore = {
  project: {
    findMany(
      args: Prisma.ProjectFindManyArgs & { select: typeof projectSelect },
    ): Promise<ProjectSearchHit[]>;
  };
};

export async function loadMatchingProjects(
  rawQuery: string,
  { includeDescription = false, store }: {
    includeDescription?: boolean;
    store?: ProjectSearchStore;
  } = {},
): Promise<ProjectSearchHit[]> {
  const query = normalizeSearchQuery(rawQuery);
  if (!isSearchableQuery(query)) {
    return [];
  }

  const db = store ?? (await import("@/lib/db/prisma")).prisma;
  const match = { contains: query, mode: "insensitive" as const };
  return db.project.findMany({
    where: {
      OR: [
        { name: match },
        { company: { name: match } },
        ...(includeDescription ? [{ description: match }] : []),
      ],
    },
    take: SEARCH_LIMIT_PER_KIND,
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: projectSelect,
  });
}
