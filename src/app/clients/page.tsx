import type { Metadata } from "next";
import { ClientExplorer } from "@/components/clients/client-explorer";
import { PageHeader } from "@/components/layout/page-header";
import { MotionGroup, PageEnter } from "@/components/motion/animate-in";
import { listClientCompanies } from "@/lib/queries/clients";

export const metadata: Metadata = {
  title: "Clients",
};

export const dynamic = "force-dynamic";

export default async function ClientsPage() {
  const clients = await listClientCompanies();

  return (
    <PageEnter className="mx-auto max-w-[92rem] space-y-6">
      <MotionGroup index={0} as="header">
        <PageHeader
          meta="Relations client"
          title="Clients"
          description="Une liste courte, un accès direct à chaque fiche."
        />
      </MotionGroup>
      <MotionGroup index={1}>
        <ClientExplorer clients={clients} />
      </MotionGroup>
    </PageEnter>
  );
}
