import "server-only";

import { LOGIN_PATH } from "@/lib/auth/config";
import { getSessionUser } from "@/lib/auth/session";
import type { SessionUser } from "@/lib/auth/types";

export async function requireAuthenticatedUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) {
    const { redirect } = await import("next/navigation");
    redirect(LOGIN_PATH);
    throw new Error("Authentification requise.");
  }

  return user;
}
