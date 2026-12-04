import "server-only";

import {
  ERROR_GITHUB_HOME,
  summarizeGitHubHome,
  type GitHubHomeSummary,
} from "@/lib/dashboard/github-home";
import { logServerError } from "@/lib/observability/log-error";
import { getGitHubOverview } from "@/lib/queries/github";

const HOME_GITHUB_TIMEOUT_MS = 6_000;

/** Ne lève jamais : l'accueil reste disponible sans GITHUB_TOKEN, sur erreur API ou lenteur. */
export async function loadGitHubHomeSummary(): Promise<GitHubHomeSummary> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error("Délai GitHub dépassé")),
        HOME_GITHUB_TIMEOUT_MS,
      );
    });
    const overview = await Promise.race([getGitHubOverview(), timeout]);
    return summarizeGitHubHome(overview);
  } catch (error) {
    logServerError("home-github", error);
    return ERROR_GITHUB_HOME;
  } finally {
    clearTimeout(timer);
  }
}
