import type { Metadata } from "next";
import { AnalyticsView } from "@/components/analytics/analytics-view";
import { PeriodSwitcher } from "@/components/analytics/period-switcher";
import { PageHeader } from "@/components/layout/page-header";
import { MotionGroup, PageEnter } from "@/components/motion/animate-in";
import { parseAnalyticsPeriod } from "@/lib/dates";
import { getAnalyticsReport } from "@/lib/queries/analytics";

export const metadata: Metadata = {
  title: "Analytique",
};

export const dynamic = "force-dynamic";

function firstString(value: string | string[] | undefined) {
  return typeof value === "string" ? value : undefined;
}

export default async function AnalyticsPage({
  searchParams,
}: PageProps<"/analytics">) {
  const params = await searchParams;
  const period = parseAnalyticsPeriod(firstString(params.periode));
  const report = await getAnalyticsReport(period);

  return (
    <PageEnter className="mx-auto flex max-w-7xl flex-col gap-6">
      <MotionGroup index={0} as="header">
        <PageHeader
          meta="Pilotage"
          title="Analytique"
          description="Les chiffres et graphiques sont ici, pas sur les fiches client."
          actions={<PeriodSwitcher period={period} />}
        />
      </MotionGroup>
      <MotionGroup index={1}>
        <AnalyticsView report={report} />
      </MotionGroup>
    </PageEnter>
  );
}
