import type { Metadata } from "next";
import Link from "next/link";
import { requireAuthenticatedUser } from "@/lib/auth/dal";
import { PageHeader } from "@/components/layout/page-header";
import { buttonVariants } from "@/components/ui/button-variants";
import { Card } from "@/components/ui/card";
import { GoogleCalendarCard } from "@/components/settings/google-calendar-card";
import { getGoogleConnectionPublic } from "@/lib/integrations/google/connection";

export const metadata: Metadata = {
  title: "Paramètres",
};

export const dynamic = "force-dynamic";

function firstString(value: string | string[] | undefined) {
  return typeof value === "string" ? value : undefined;
}

export default async function ParametresPage({
  searchParams,
}: PageProps<"/parametres">) {
  const user = await requireAuthenticatedUser();
  const params = await searchParams;
  const flash = firstString(params.google) ?? null;
  const connection = await getGoogleConnectionPublic(user.id);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Paramètres"
        description="Profil, préférences et intégrations (Google Calendar)."
      />
      <GoogleCalendarCard connection={connection} flash={flash} />
      {user.role === "ADMIN" ? (
        <Card className="flex flex-col gap-3 px-5 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <h2 className="text-section text-foreground">Widget bureau Windows</h2>
            <p className="text-body text-muted">
              Émettre ou révoquer le jeton de lecture du cockpit (administrateurs).
            </p>
          </div>
          <Link href="/parametres/widget" className={buttonVariants({ variant: "secondary" })}>
            Gérer le jeton
          </Link>
        </Card>
      ) : null}
    </div>
  );
}
