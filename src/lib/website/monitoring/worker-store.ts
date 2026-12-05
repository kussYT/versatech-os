import "server-only";

import { loadWebsitePortfolioData } from "@/lib/queries/websites";
import { isMonitoredPortfolioStatus } from "@/lib/website/portfolio";
import type { MonitoringStore } from "./run";
import { loadLatestChecks, recordWebsiteCheck } from "./store";

/**
 * Sites suivis : IN_DEVELOPMENT / LIVE / MAINTENANCE avec une URL
 * (statut métier = `buildWebsiteStatus` ; préprod / preview inclus).
 */
export const prismaMonitoringStore: MonitoringStore = {
  async listTargets() {
    const portfolio = await loadWebsitePortfolioData();
    const targets = portfolio.rows.flatMap((row) =>
      isMonitoredPortfolioStatus(row.status) && row.url
        ? [{ companyId: row.companyId, url: row.url.href }]
        : [],
    );
    const latest = await loadLatestChecks(targets.map((target) => target.companyId));
    return targets.map((target) => ({
      ...target,
      lastCheckedAt: latest.get(target.companyId)?.checkedAt ?? null,
    }));
  },

  recordCheck: recordWebsiteCheck,
};
