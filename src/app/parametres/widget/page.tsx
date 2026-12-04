import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { WidgetTokenCard } from "@/components/settings/widget-token-card";
import { requireAuthenticatedUser } from "@/lib/auth/dal";
import { listActiveApiTokens, listProjectChoices } from "@/lib/vos-api/tokens";

export const metadata: Metadata = {
  title: "Jeton du widget bureau",
};

export const dynamic = "force-dynamic";

export default async function WidgetTokenPage() {
  const user = await requireAuthenticatedUser();
  if (user.role !== "ADMIN") {
    notFound();
  }

  const [projects, tokens] = await Promise.all([
    listProjectChoices({ admin: user }),
    listActiveApiTokens({ admin: user }),
  ]);
  if (!projects.ok || !tokens.ok) {
    throw new Error("Lecture des jetons impossible.");
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Jeton du widget bureau"
        description="Émettre et révoquer le jeton cockpit.read du widget Windows. Réservé aux administrateurs."
      />
      <WidgetTokenCard projects={projects.data} tokens={tokens.data} />
    </div>
  );
}
