import "server-only";

import { requireAuthenticatedUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/prisma";
import { buildWebsitePortfolio, type WebsitePortfolio } from "@/lib/website/portfolio";

/** Entreprises avec une URL ou au moins un projet : base de la vue « État des sites ». */
export async function getWebsitePortfolio(now: Date = new Date()): Promise<WebsitePortfolio> {
  await requireAuthenticatedUser();
  return loadWebsitePortfolioData(now);
}

/** Même lecture que la vue « État des sites », sans redirection. L'appelant doit déjà avoir authentifié l'acteur. */
export async function loadWebsitePortfolioData(now: Date = new Date()): Promise<WebsitePortfolio> {
  const companies = await prisma.company.findMany({
    where: {
      OR: [{ website: { not: null } }, { projects: { some: {} } }],
    },
    select: {
      id: true,
      name: true,
      website: true,
      websiteProjectId: true,
      projects: {
        select: {
          id: true,
          name: true,
          status: true,
          completedAt: true,
          createdAt: true,
          updatedAt: true,
          startDate: true,
        },
      },
      maintenanceContracts: {
        select: {
          id: true,
          status: true,
          monthlyAmount: true,
          startDate: true,
          projectId: true,
        },
      },
    },
  });

  return buildWebsitePortfolio(
    companies.map((company) => ({
      id: company.id,
      name: company.name,
      website: company.website,
      websiteProjectId: company.websiteProjectId,
      projects: company.projects,
      contracts: company.maintenanceContracts.map((contract) => ({
        id: contract.id,
        status: contract.status,
        monthlyAmount: contract.monthlyAmount.toString(),
        startDate: contract.startDate,
        projectId: contract.projectId,
      })),
    })),
    now,
  );
}
