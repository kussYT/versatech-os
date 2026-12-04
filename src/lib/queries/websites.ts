import "server-only";

import { requireAuthenticatedUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/prisma";
import { loadMonitoringByCompany } from "@/lib/website/monitoring/store";
import { logServerError } from "@/lib/observability/log-error";
import {
  buildWebsitePortfolio,
  type WebsiteMonitoringAlertRow,
  type WebsitePortfolio,
} from "@/lib/website/portfolio";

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

  const monitoring = await loadMonitoringByCompany(
    companies.map((company) => company.id),
    now,
  );

  return buildWebsitePortfolio(
    companies.map((company) => ({
      id: company.id,
      name: company.name,
      website: company.website,
      websiteProjectId: company.websiteProjectId,
      projects: company.projects,
      monitoring: monitoring.get(company.id) ?? null,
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

/** Alertes DOWN / SSL pour l'accueil. Lecture base seule ; une erreur ne doit jamais casser « Aujourd'hui ». */
export async function loadSiteMonitoringAlerts(
  now: Date = new Date(),
): Promise<WebsiteMonitoringAlertRow[]> {
  try {
    return (await loadWebsitePortfolioData(now)).monitoringAlerts;
  } catch (error) {
    logServerError("website-monitoring-home", error);
    return [];
  }
}
