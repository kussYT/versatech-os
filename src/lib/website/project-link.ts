/**
 * Persistance du projet site explicite (`Company.websiteProjectId`).
 *
 * `projectId: null` revient à l'heuristique `selectPrincipalProject`.
 * Le projet choisi doit appartenir à l'entreprise. Journal `ActivityLog` obligatoire.
 */

import { z } from "zod";
import type { SessionUser } from "@/lib/auth/types";
import {
  fieldErrorsFromZod,
  serviceFail,
  serviceOk,
  type ServiceResult,
} from "@/lib/services/_shared/result";

export const WEBSITE_PROJECT_VALIDATION_MESSAGE = "Vérifiez le projet sélectionné.";
export const WEBSITE_COMPANY_NOT_FOUND_MESSAGE = "Entreprise introuvable.";
export const WEBSITE_PROJECT_NOT_FOUND_MESSAGE = "Ce projet n'appartient pas à cette entreprise.";

export const setWebsiteProjectSchema = z.object({
  companyId: z.string().trim().min(1),
  projectId: z
    .string()
    .trim()
    .nullable()
    .transform((value) => (value ? value : null)),
});

export type SetWebsiteProjectInput = z.input<typeof setWebsiteProjectSchema>;

export type WebsiteProjectLinkTx = {
  company: {
    findUnique: (args: {
      where: { id: string };
      select: { id: true; websiteProjectId: true };
    }) => Promise<{ id: string; websiteProjectId: string | null } | null>;
    update: (args: {
      where: { id: string };
      data: { websiteProjectId: string | null };
    }) => Promise<unknown>;
  };
  project: {
    findFirst: (args: {
      where: { id: string; companyId: string };
      select: { id: true };
    }) => Promise<{ id: string } | null>;
  };
  activityLog: {
    create: (args: {
      data: {
        actorId: string;
        entityType: "Company";
        entityId: string;
        action: "company.website_project_changed";
        metadata: { from: string | null; to: string | null };
      };
    }) => Promise<unknown>;
  };
};

export type WebsiteProjectLinkStore = {
  $transaction: <T>(fn: (tx: WebsiteProjectLinkTx) => Promise<T>) => Promise<T>;
};

export type WebsiteProjectLinkDeps = {
  store?: WebsiteProjectLinkStore;
};

async function resolveStore(store?: WebsiteProjectLinkStore): Promise<WebsiteProjectLinkStore> {
  if (store) {
    return store;
  }
  const { prisma } = await import("@/lib/db/prisma");
  return prisma as unknown as WebsiteProjectLinkStore;
}

export async function setCompanyWebsiteProject(
  input: SetWebsiteProjectInput,
  actor: SessionUser | null | undefined,
  deps: WebsiteProjectLinkDeps = {},
): Promise<ServiceResult<{ companyId: string; projectId: string | null; unchanged: boolean }>> {
  if (!actor?.id) {
    return serviceFail("AUTH_REQUIRED", "Authentification requise.");
  }

  const parsed = setWebsiteProjectSchema.safeParse(input);
  if (!parsed.success) {
    return serviceFail("VALIDATION", WEBSITE_PROJECT_VALIDATION_MESSAGE, fieldErrorsFromZod(parsed.error));
  }

  const { companyId, projectId } = parsed.data;
  const store = await resolveStore(deps.store);

  return store.$transaction(async (tx) => {
    const company = await tx.company.findUnique({
      where: { id: companyId },
      select: { id: true, websiteProjectId: true },
    });
    if (!company) {
      return serviceFail("NOT_FOUND", WEBSITE_COMPANY_NOT_FOUND_MESSAGE);
    }

    if (projectId) {
      const project = await tx.project.findFirst({
        where: { id: projectId, companyId: company.id },
        select: { id: true },
      });
      if (!project) {
        return serviceFail("VALIDATION", WEBSITE_PROJECT_NOT_FOUND_MESSAGE, {
          projectId: [WEBSITE_PROJECT_NOT_FOUND_MESSAGE],
        });
      }
    }

    if (company.websiteProjectId === projectId) {
      return serviceOk({ companyId: company.id, projectId, unchanged: true });
    }

    await tx.company.update({
      where: { id: company.id },
      data: { websiteProjectId: projectId },
    });
    await tx.activityLog.create({
      data: {
        actorId: actor.id,
        entityType: "Company",
        entityId: company.id,
        action: "company.website_project_changed",
        metadata: { from: company.websiteProjectId, to: projectId },
      },
    });

    return serviceOk({ companyId: company.id, projectId, unchanged: false });
  });
}
