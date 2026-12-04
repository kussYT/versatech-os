import "server-only";

import { loadWebsitePortfolioData } from "@/lib/queries/websites";
import type { MonitoringStore } from "./run";
import { loadLatestChecks, recordWebsiteCheck } from "./store";

/** Sites suivis : « En ligne » et « En maintenance » avec une URL (statut métier = `buildWebsiteStatus`). */
export const prismaMonitoringStore: MonitoringStore = {
  async listTargets() {
    const portfolio = await loadWebsitePortfolioData();
    const targets = portfolio.rows.flatMap((row) =>
      (row.status === "LIVE" || row.status === "MAINTENANCE") && row.url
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
