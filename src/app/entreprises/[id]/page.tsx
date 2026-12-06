import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { CompanyHub } from "@/components/crm/company-hub";
import { getCompanyDetail } from "@/lib/queries/companies";
import { loadJourneyBoard } from "@/lib/queries/journey";
import { listPaymentFormOptions } from "@/lib/queries/payments";

export const dynamic = "force-dynamic";

/** Déduplique metadata + page dans la même requête RSC. */
const loadCompanyDetailCached = cache(getCompanyDetail);

export async function generateMetadata({
  params,
}: PageProps<"/entreprises/[id]">): Promise<Metadata> {
  const { id } = await params;
  const company = await loadCompanyDetailCached(id);
  return { title: company?.name ?? "Entreprise" };
}

export default async function CompanyPage({
  params,
}: PageProps<"/entreprises/[id]">) {
  const { id } = await params;
  const [company, paymentOptions, journeyBoard] = await Promise.all([
    loadCompanyDetailCached(id),
    listPaymentFormOptions({ companyId: id }),
    loadJourneyBoard(id),
  ]);

  if (!company) {
    notFound();
  }

  return <CompanyHub company={company} paymentOptions={paymentOptions} journeyBoard={journeyBoard} />;
}
