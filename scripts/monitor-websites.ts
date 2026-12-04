/**
 * Worker de monitoring HTTP/SSL des sites clients (VTOS-14).
 *
 * À planifier hors de l'application (cron, timer systemd, tâche planifiée de la plateforme) :
 *   npm run monitoring:websites
 *
 * Écrit uniquement WebsiteCheck / WebsiteIncident (+ ActivityLog). Jamais lancé par le rendu SSR.
 * Limites optionnelles : MONITORING_MAX_SITES, MONITORING_CONCURRENCY,
 * MONITORING_MIN_INTERVAL_MINUTES, MONITORING_MAX_RUN_SECONDS (toutes bornées).
 */
import "dotenv/config";

import { prisma } from "../src/lib/db/prisma";
import { probeWebsite } from "../src/lib/website/monitoring/probe";
import { readMonitoringOptions, runMonitoring } from "../src/lib/website/monitoring/run";
import { prismaMonitoringStore } from "../src/lib/website/monitoring/worker-store";

async function main() {
  const options = readMonitoringOptions(process.env);
  const summary = await runMonitoring(
    {
      store: prismaMonitoringStore,
      probe: (url) => probeWebsite(url),
      onError: (error, companyId) => {
        const code = (error as { code?: string } | undefined)?.code ?? "unknown";
        console.error(`[website-monitoring] company=${companyId} error=${code}`);
      },
    },
    options,
  );
  console.log(JSON.stringify({ event: "website-monitoring.run", ...summary }));
  if (summary.failed > 0) {
    process.exitCode = 1;
  }
}

main()
  .catch((error: unknown) => {
    console.error("[website-monitoring] run failed:", (error as Error | undefined)?.message ?? "unknown");
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
