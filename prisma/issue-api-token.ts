import "dotenv/config";

import { prisma } from "../src/lib/db/prisma";
import { issueApiToken } from "../src/lib/vos-api/tokens";

function databaseName(url: string | undefined) {
  if (!url) return "";
  try {
    return new URL(url.replace(/^postgres(ql)?:\/\//i, "http://")).pathname.replace(/^\//, "");
  } catch {
    return "";
  }
}

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Refusing to issue an API token in production.");
  }
  const database = databaseName(process.env.DATABASE_URL);
  if (!database.endsWith("_test")) {
    throw new Error("Refusing to issue an API token outside a test database.");
  }

  const email = process.env.API_TOKEN_ADMIN_EMAIL?.trim();
  const integrationName = process.env.API_TOKEN_INTEGRATION_NAME?.trim();
  const label = process.env.API_TOKEN_LABEL?.trim();
  const expiresAt = process.env.API_TOKEN_EXPIRES_AT?.trim();
  const operations = (process.env.API_TOKEN_OPERATIONS ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  const projectIds = (process.env.API_TOKEN_PROJECT_IDS ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);

  if (!email || !integrationName || !label || !expiresAt) {
    throw new Error(
      "Set API_TOKEN_ADMIN_EMAIL, API_TOKEN_INTEGRATION_NAME, API_TOKEN_LABEL and API_TOKEN_EXPIRES_AT.",
    );
  }

  const admin = await prisma.user.findUnique({
    where: { email },
    select: { id: true, name: true, email: true, role: true },
  });
  if (!admin || admin.role !== "ADMIN") {
    throw new Error("API_TOKEN_ADMIN_EMAIL must be an existing ADMIN user.");
  }

  const issued = await issueApiToken({
    admin,
    integrationName,
    label,
    expiresAt: new Date(expiresAt),
    operations,
    projectIds,
  });
  if (!issued.ok) {
    throw new Error(issued.message);
  }

  process.stdout.write(`${issued.data.token}\n`);
}

main()
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : "Unable to issue the token.";
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
