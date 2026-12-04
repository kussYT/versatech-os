import "server-only";

import type { SessionUser } from "@/lib/auth/types";
import { prisma } from "@/lib/db/prisma";
import { serviceFail, serviceOk, type ServiceResult } from "@/lib/services/_shared/result";
import { VOS_OPERATIONS, type ApiGrant, type VosOperation } from "./access";
import { generateApiToken, hashApiToken } from "./token-format";
import { API_TOKEN_MAX_DAYS, API_TOKEN_MAX_PROJECTS } from "./widget-token";

const MAX_LIFETIME_MS = API_TOKEN_MAX_DAYS * 24 * 60 * 60 * 1000;
const MAX_PROJECTS = API_TOKEN_MAX_PROJECTS;

export type IssuedApiToken = {
  integrationId: string;
  tokenId: string;
  expiresAt: string;
  /** Secret en clair, remis une seule fois à l'appelant. Ne pas le journaliser. */
  token: string;
};

function isOperation(value: string): value is VosOperation {
  return (VOS_OPERATIONS as readonly string[]).includes(value);
}

function cleanList(values: readonly string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

export async function issueApiToken(input: {
  admin: SessionUser;
  integrationName: string;
  label: string;
  expiresAt: Date;
  operations: readonly string[];
  projectIds: readonly string[];
}): Promise<ServiceResult<IssuedApiToken>> {
  if (input.admin.role !== "ADMIN" || !input.admin.id) {
    return serviceFail("FORBIDDEN", "Seul un administrateur peut émettre un jeton.");
  }

  const name = input.integrationName.trim();
  const label = input.label.trim();
  if (!name || name.length > 80 || !label || label.length > 80) {
    return serviceFail("VALIDATION", "Indiquez un nom d'intégration et un libellé.");
  }

  const lifetime = input.expiresAt.getTime() - Date.now();
  if (!Number.isFinite(lifetime) || lifetime <= 0 || lifetime > MAX_LIFETIME_MS) {
    return serviceFail("VALIDATION", "Le jeton doit expirer dans les 90 jours.");
  }

  const operations = cleanList(input.operations);
  if (operations.length === 0 || operations.some((operation) => !isOperation(operation))) {
    return serviceFail("VALIDATION", "Choisissez des opérations du contrat.");
  }

  const projectIds = cleanList(input.projectIds);
  if (projectIds.length > MAX_PROJECTS) {
    return serviceFail("VALIDATION", "Limitez le périmètre à 50 projets.");
  }
  if (projectIds.length > 0) {
    const found = await prisma.project.findMany({
      where: { id: { in: projectIds } },
      select: { id: true },
    });
    if (found.length !== projectIds.length) {
      return serviceFail("VALIDATION", "Un projet du périmètre est introuvable.");
    }
  }

  const token = generateApiToken();
  const tokenHash = hashApiToken(token);

  const created = await prisma.$transaction(async (tx) => {
    const integration = await tx.apiIntegration.create({
      data: { name },
      select: { id: true },
    });
    const row = await tx.apiAccessToken.create({
      data: {
        integrationId: integration.id,
        tokenHash,
        label,
        expiresAt: input.expiresAt,
        operations: { create: operations.map((operation) => ({ operation })) },
        projects: { create: projectIds.map((projectId) => ({ projectId })) },
      },
      select: { id: true, expiresAt: true },
    });
    await tx.activityLog.create({
      data: {
        actorId: input.admin.id,
        integrationId: integration.id,
        entityType: "ApiAccessToken",
        entityId: row.id,
        action: "api_token.issued",
        metadata: {
          operationCount: operations.length,
          projectCount: projectIds.length,
        },
      },
    });
    return { integrationId: integration.id, tokenId: row.id, expiresAt: row.expiresAt };
  });

  return serviceOk({
    integrationId: created.integrationId,
    tokenId: created.tokenId,
    expiresAt: created.expiresAt.toISOString(),
    token,
  });
}

export async function revokeApiToken(input: {
  admin: SessionUser;
  tokenId: string;
}): Promise<ServiceResult<{ tokenId: string; revoked: boolean }>> {
  if (input.admin.role !== "ADMIN" || !input.admin.id) {
    return serviceFail("FORBIDDEN", "Seul un administrateur peut révoquer un jeton.");
  }
  const tokenId = input.tokenId.trim();
  const row = await prisma.apiAccessToken.findUnique({
    where: { id: tokenId },
    select: { id: true, integrationId: true, revokedAt: true },
  });
  if (!row) {
    return serviceFail("NOT_FOUND", "Jeton introuvable.");
  }
  if (row.revokedAt) {
    return serviceOk({ tokenId: row.id, revoked: true });
  }
  await prisma.$transaction(async (tx) => {
    await tx.apiAccessToken.update({
      where: { id: row.id },
      data: { revokedAt: new Date() },
    });
    await tx.activityLog.create({
      data: {
        actorId: input.admin.id,
        integrationId: row.integrationId,
        entityType: "ApiAccessToken",
        entityId: row.id,
        action: "api_token.revoked",
        metadata: { integrationId: row.integrationId },
      },
    });
  });
  return serviceOk({ tokenId: row.id, revoked: true });
}

export type ActiveApiToken = {
  tokenId: string;
  integrationName: string;
  label: string;
  createdAt: string;
  expiresAt: string;
  operations: string[];
  projectCount: number;
};

/** Jetons ni révoqués ni expirés. Jamais l'empreinte ni le secret. */
export const ACTIVE_TOKEN_LIST_LIMIT = 100;

export async function listActiveApiTokens(input: {
  admin: SessionUser;
  now?: Date;
  /** Limite la liste à une intégration (rotation). */
  integrationName?: string;
}): Promise<ServiceResult<ActiveApiToken[]>> {
  if (input.admin.role !== "ADMIN" || !input.admin.id) {
    return serviceFail("FORBIDDEN", "Seul un administrateur peut lister les jetons.");
  }
  const rows = await prisma.apiAccessToken.findMany({
    where: {
      revokedAt: null,
      expiresAt: { gt: input.now ?? new Date() },
      integration: {
        disabledAt: null,
        ...(input.integrationName ? { name: input.integrationName } : {}),
      },
    },
    orderBy: { createdAt: "desc" },
    take: ACTIVE_TOKEN_LIST_LIMIT,
    select: {
      id: true,
      label: true,
      createdAt: true,
      expiresAt: true,
      integration: { select: { name: true } },
      operations: { select: { operation: true } },
      _count: { select: { projects: true } },
    },
  });
  return serviceOk(
    rows.map((row) => ({
      tokenId: row.id,
      integrationName: row.integration.name,
      label: row.label,
      createdAt: row.createdAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
      operations: row.operations.map((item) => item.operation).sort(),
      projectCount: row._count.projects,
    })),
  );
}

export type ProjectChoice = {
  id: string;
  name: string;
  companyName: string;
  closed: boolean;
};

const CLOSED_PROJECT_STATUSES = new Set(["COMPLETED", "ARCHIVED", "ABANDONED"]);

/** Projets proposables dans un périmètre de jeton. Pas de montant. */
export async function listProjectChoices(input: {
  admin: SessionUser;
}): Promise<ServiceResult<ProjectChoice[]>> {
  if (input.admin.role !== "ADMIN" || !input.admin.id) {
    return serviceFail("FORBIDDEN", "Seul un administrateur peut choisir un périmètre.");
  }
  const rows = await prisma.project.findMany({
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: { id: true, name: true, status: true, company: { select: { name: true } } },
  });
  return serviceOk(
    rows.map((row) => ({
      id: row.id,
      name: row.name,
      companyName: row.company.name,
      closed: CLOSED_PROJECT_STATUSES.has(row.status),
    })),
  );
}

export async function authenticateApiToken(
  token: string,
  now = new Date(),
): Promise<{ ok: true; grant: ApiGrant } | { ok: false; reason: "invalid" | "expired" | "revoked" }> {
  const row = await prisma.apiAccessToken.findUnique({
    where: { tokenHash: hashApiToken(token) },
    select: {
      id: true,
      integrationId: true,
      expiresAt: true,
      revokedAt: true,
      integration: { select: { disabledAt: true } },
      operations: { select: { operation: true } },
      projects: { select: { projectId: true } },
    },
  });
  if (!row || row.integration.disabledAt) {
    return { ok: false, reason: "invalid" };
  }
  if (row.revokedAt) {
    return { ok: false, reason: "revoked" };
  }
  if (row.expiresAt.getTime() <= now.getTime()) {
    return { ok: false, reason: "expired" };
  }
  const operations = row.operations.map((item) => item.operation).filter(isOperation);
  return {
    ok: true,
    grant: {
      integrationId: row.integrationId,
      tokenId: row.id,
      operations,
      projectIds: row.projects.map((item) => item.projectId),
    },
  };
}
