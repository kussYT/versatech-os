import assert from "node:assert/strict";
import test from "node:test";

const TEST_DATABASE = "vos_api_v1_test";

const adminId = "user_widget_token_admin";
const memberId = "user_widget_token_member";
const companyId = "co_widget_token";
const projectA = "proj_widget_token_a";
const projectB = "proj_widget_token_b";
const integrationName = "Widget fictif W6";

const admin = {
  id: adminId,
  name: "Admin Fictif",
  email: "widget-token-admin@example.test",
  role: "ADMIN" as const,
};
const member = {
  id: memberId,
  name: "Membre Fictif",
  email: "widget-token-member@example.test",
  role: "MEMBER" as const,
};

function databaseName(url: string | undefined) {
  if (!url) return "";
  try {
    return new URL(url.replace(/^postgres(ql)?:\/\//i, "http://")).pathname.replace(/^\//, "");
  } catch {
    return "";
  }
}

test("jeton du widget : liste des actifs, périmètre, révocation, aucun secret stocké", async () => {
  assert.equal(
    databaseName(process.env.DATABASE_URL),
    TEST_DATABASE,
    `DATABASE_URL doit viser ${TEST_DATABASE}`,
  );

  const { prisma } = await import("@/lib/db/prisma");
  const { issueApiToken, revokeApiToken, listActiveApiTokens, listProjectChoices, authenticateApiToken } =
    await import("./tokens");

  async function cleanup() {
    const integrations = await prisma.apiIntegration.findMany({
      where: { name: integrationName },
      select: { id: true },
    });
    const integrationIds = integrations.map((item) => item.id);
    if (integrationIds.length > 0) {
      await prisma.activityLog.deleteMany({ where: { integrationId: { in: integrationIds } } });
      await prisma.apiAccessToken.deleteMany({ where: { integrationId: { in: integrationIds } } });
      await prisma.apiIntegration.deleteMany({ where: { id: { in: integrationIds } } });
    }
    await prisma.activityLog.deleteMany({ where: { actorId: { in: [adminId, memberId] } } });
    await prisma.project.deleteMany({ where: { id: { in: [projectA, projectB] } } });
    await prisma.company.deleteMany({ where: { id: companyId } });
    await prisma.user.deleteMany({ where: { id: { in: [adminId, memberId] } } });
  }

  try {
    await cleanup();
    await prisma.user.createMany({
      data: [
        { id: adminId, name: admin.name, email: admin.email, role: "ADMIN" },
        { id: memberId, name: member.name, email: member.email, role: "MEMBER" },
      ],
    });
    await prisma.company.create({
      data: { id: companyId, name: "Widget Jeton Fictif", lifecycleStatus: "CLIENT" },
    });
    await prisma.project.createMany({
      data: [
        { id: projectA, companyId, name: "Projet widget A", status: "PLANNED" },
        { id: projectB, companyId, name: "Projet widget B", status: "COMPLETED" },
      ],
    });

    const choices = await listProjectChoices({ admin });
    assert.ok(choices.ok);
    const a = choices.data.find((project) => project.id === projectA);
    const b = choices.data.find((project) => project.id === projectB);
    assert.equal(a?.closed, false);
    assert.equal(b?.closed, true);
    assert.equal(a?.companyName, "Widget Jeton Fictif");
    assert.equal((await listProjectChoices({ admin: member })).ok, false);

    const expiresAt = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);
    const issued = await issueApiToken({
      admin,
      integrationName,
      label: "PC bureau fictif",
      expiresAt,
      operations: ["cockpit.read"],
      projectIds: [projectA, projectB],
    });
    assert.ok(issued.ok);

    const auth = await authenticateApiToken(issued.data.token);
    assert.ok(auth.ok);
    assert.deepEqual([...auth.grant.operations], ["cockpit.read"]);
    assert.deepEqual([...auth.grant.projectIds].sort(), [projectA, projectB]);

    const listed = await listActiveApiTokens({ admin });
    assert.ok(listed.ok);
    const row = listed.data.find((item) => item.tokenId === issued.data.tokenId);
    assert.ok(row);
    assert.equal(row.integrationName, integrationName);
    assert.equal(row.label, "PC bureau fictif");
    assert.deepEqual(row.operations, ["cockpit.read"]);
    assert.equal(row.projectCount, 2);
    assert.doesNotMatch(JSON.stringify(listed.data), new RegExp(issued.data.token));
    assert.ok(!("tokenHash" in row));
    assert.equal((await listActiveApiTokens({ admin: member })).ok, false);
    const filtered = await listActiveApiTokens({ admin, integrationName });
    assert.ok(filtered.ok);
    assert.ok(filtered.data.length >= 1);
    assert.ok(filtered.data.every((item) => item.integrationName === integrationName));

    const expired = await issueApiToken({
      admin,
      integrationName,
      label: "Expiré fictif",
      expiresAt: new Date(Date.now() + 60_000),
      operations: ["cockpit.read"],
      projectIds: [projectA],
    });
    assert.ok(expired.ok);
    const later = await listActiveApiTokens({ admin, now: new Date(Date.now() + 120_000) });
    assert.ok(later.ok);
    assert.equal(later.data.some((item) => item.tokenId === expired.data.tokenId), false);
    assert.equal(later.data.some((item) => item.tokenId === issued.data.tokenId), true);

    const refused = await revokeApiToken({ admin: member, tokenId: issued.data.tokenId });
    assert.equal(refused.ok, false);
    assert.equal((await authenticateApiToken(issued.data.token)).ok, true);

    const revoked = await revokeApiToken({ admin, tokenId: issued.data.tokenId });
    assert.ok(revoked.ok);
    const afterRevoke = await authenticateApiToken(issued.data.token);
    assert.equal(afterRevoke.ok, false);
    const relisted = await listActiveApiTokens({ admin });
    assert.ok(relisted.ok);
    assert.equal(relisted.data.some((item) => item.tokenId === issued.data.tokenId), false);

    const logs = await prisma.activityLog.findMany({
      where: { entityId: issued.data.tokenId },
      select: { action: true, metadata: true },
    });
    assert.deepEqual(logs.map((log) => log.action).sort(), ["api_token.issued", "api_token.revoked"]);
    assert.doesNotMatch(JSON.stringify(logs), new RegExp(issued.data.token));
  } finally {
    await cleanup();
    await prisma.$disconnect();
  }
});
