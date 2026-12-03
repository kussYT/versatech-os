import "dotenv/config";

import { prisma } from "../src/lib/db/prisma";
import { revokeApiToken } from "../src/lib/vos-api/tokens";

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
    throw new Error("Refusing to revoke an API token in production.");
  }
  const database = databaseName(process.env.DATABASE_URL);
  if (!database.endsWith("_test")) {
    throw new Error("Refusing to revoke an API token outside a test database.");
  }

  const email = process.env.API_TOKEN_ADMIN_EMAIL?.trim();
  const tokenId = process.env.API_TOKEN_ID?.trim();
  if (!email || !tokenId) {
    throw new Error("Set API_TOKEN_ADMIN_EMAIL and API_TOKEN_ID.");
  }

  const admin = await prisma.user.findUnique({
    where: { email },
    select: { id: true, name: true, email: true, role: true },
  });
  if (!admin || admin.role !== "ADMIN") {
    throw new Error("API_TOKEN_ADMIN_EMAIL must be an existing ADMIN user.");
  }

  const revoked = await revokeApiToken({ admin, tokenId });
  if (!revoked.ok) {
    throw new Error(revoked.message);
  }
  process.stdout.write(`revoked ${revoked.data.tokenId}\n`);
}

main()
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : "Unable to revoke the token.";
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
