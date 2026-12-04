import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { WebsitePortfolioView } from "@/components/website/website-portfolio";
import { getWebsitePortfolio } from "@/lib/queries/websites";
import { parsePortfolioStatusFilter } from "@/lib/website/portfolio";

export const metadata: Metadata = {
  title: "Sites",
};

export const dynamic = "force-dynamic";

export default async function SitesPage({ searchParams }: PageProps<"/sites">) {
  const params = await searchParams;
  const filter = parsePortfolioStatusFilter(params.statut);
  const portfolio = await getWebsitePortfolio();

  return (
    <div className="space-y-6">
      <PageHeader
        title="État des sites"
        description="Sites clients gérés par VersaTech : statut, mise en ligne et maintenance."
      />
      <WebsitePortfolioView portfolio={portfolio} filter={filter} />
    </div>
  );
}
