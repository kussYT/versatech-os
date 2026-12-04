import "server-only";

import { requireAuthenticatedUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/prisma";
import {
  fetchOpenPullRequestLinks,
  isGitHubConfigured,
} from "@/lib/integrations/github";
import {
  fetchPlaneActiveWorkItems,
  fetchPlaneProjects,
  isPlaneConfigured,
  type PlaneProject,
} from "@/lib/integrations/plane";
import {
  buildPlaneTicketViews,
  type PlanePullRequestLink,
  type PlaneTicketView,
} from "@/lib/integrations/plane-tickets";

export type PlaneLinkedProject = {
  id: string;
  name: string;
};

export type HomePlaneTicket = PlaneTicketView & {
  linkedProject: PlaneLinkedProject | null;
};

export type HomePlaneTickets =
  | { state: "unconfigured" }
  | { state: "error"; message: string }
  | { state: "ok"; tickets: HomePlaneTicket[]; pullRequestsWarning: string | null };

export type ProjectPlaneSnapshot = {
  configured: boolean;
  planeProjectId: string | null;
  planeIdentifier: string | null;
  planeProjectUrl: string | null;
  tickets: PlaneTicketView[];
  error: string | null;
  pullRequestsWarning: string | null;
  availableProjects: Pick<PlaneProject, "id" | "name" | "identifier">[];
};

type RepositoryRef = { owner: string; name: string };

async function loadPullRequestLinks(repositories: RepositoryRef[]): Promise<{
  pulls: PlanePullRequestLink[];
  warning: string | null;
}> {
  if (repositories.length === 0) {
    return { pulls: [], warning: null };
  }
  if (!isGitHubConfigured()) {
    return { pulls: [], warning: "GitHub n'est pas configuré : PR non affichées." };
  }

  const unique = new Map(
    repositories.map((repository) => [
      `${repository.owner}/${repository.name}`.toLowerCase(),
      repository,
    ]),
  );
  const results = await Promise.all(
    [...unique.values()].map((repository) =>
      fetchOpenPullRequestLinks(repository.owner, repository.name),
    ),
  );

  const pulls: PlanePullRequestLink[] = [];
  let failed = false;
  for (const result of results) {
    if (result.ok) {
      pulls.push(...result.data);
    } else {
      failed = true;
    }
  }

  return {
    pulls,
    warning: failed ? "Certaines PR GitHub n'ont pas pu être chargées." : null,
  };
}

export async function loadHomePlaneTickets(): Promise<HomePlaneTickets> {
  await requireAuthenticatedUser();
  return loadPlaneTicketsData();
}

/** Même composition que l'accueil, sans redirection. L'appelant doit déjà avoir authentifié l'acteur. */
export async function loadPlaneTicketsData(): Promise<HomePlaneTickets> {
  if (!isPlaneConfigured()) {
    return { state: "unconfigured" };
  }

  const [items, linkedProjects] = await Promise.all([
    fetchPlaneActiveWorkItems(),
    prisma.project.findMany({
      where: { planeProjectId: { not: null } },
      select: {
        id: true,
        name: true,
        planeProjectId: true,
        repositories: {
          where: { provider: "github" },
          select: { owner: true, name: true },
        },
      },
    }),
  ]);

  if (!items.ok) {
    return { state: "error", message: items.error.message };
  }

  const projectByPlaneId = new Map<string, PlaneLinkedProject>();
  for (const project of linkedProjects) {
    if (project.planeProjectId && !projectByPlaneId.has(project.planeProjectId)) {
      projectByPlaneId.set(project.planeProjectId, {
        id: project.id,
        name: project.name,
      });
    }
  }

  const boardItems = buildPlaneTicketViews(items.data);
  const activePlaneIds = new Set(boardItems.map((ticket) => ticket.projectId));
  const repositories = linkedProjects
    .filter(
      (project) => project.planeProjectId && activePlaneIds.has(project.planeProjectId),
    )
    .flatMap((project) => project.repositories);
  const { pulls, warning } =
    boardItems.length > 0
      ? await loadPullRequestLinks(repositories)
      : { pulls: [], warning: null };

  return {
    state: "ok",
    pullRequestsWarning: warning,
    tickets: buildPlaneTicketViews(items.data, pulls).map((ticket) => ({
      ...ticket,
      linkedProject: projectByPlaneId.get(ticket.projectId) ?? null,
    })),
  };
}

export async function loadProjectPlane(project: {
  planeProjectId: string | null;
  planeIdentifier: string | null;
  repositories: RepositoryRef[];
}): Promise<ProjectPlaneSnapshot> {
  await requireAuthenticatedUser();

  const base: ProjectPlaneSnapshot = {
    configured: isPlaneConfigured(),
    planeProjectId: project.planeProjectId,
    planeIdentifier: project.planeIdentifier,
    planeProjectUrl: null,
    tickets: [],
    error: null,
    pullRequestsWarning: null,
    availableProjects: [],
  };

  if (!base.configured) {
    return base;
  }

  const planeProjects = await fetchPlaneProjects();
  if (!planeProjects.ok) {
    return { ...base, error: planeProjects.error.message };
  }

  base.availableProjects = planeProjects.data.map(({ id, name, identifier }) => ({
    id,
    name,
    identifier,
  }));

  if (!project.planeProjectId) {
    return base;
  }

  const linked = planeProjects.data.find((item) => item.id === project.planeProjectId);
  base.planeProjectUrl = linked?.url ?? null;
  if (!linked) {
    return { ...base, error: "Le projet Plane lié est introuvable dans ce workspace." };
  }

  const items = await fetchPlaneActiveWorkItems({ projectId: linked.id });
  if (!items.ok) {
    return { ...base, error: items.error.message };
  }

  const { pulls, warning } = await loadPullRequestLinks(project.repositories);
  return {
    ...base,
    tickets: buildPlaneTicketViews(items.data, pulls),
    pullRequestsWarning: warning,
  };
}
