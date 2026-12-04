import Link from "next/link";
import { GitBranch } from "lucide-react";
import { formatDateTime } from "@/lib/crm/form-data";
import type { GitHubHomeSummary } from "@/lib/dashboard/github-home";
import type { GitHubCiState } from "@/lib/integrations/github-pulls";

type HomeGitHubCardProps = {
  summary: GitHubHomeSummary;
};

const CI_LABELS: Record<GitHubCiState, string> = {
  success: "CI verte",
  failure: "CI en échec",
  pending: "CI en cours",
  none: "Aucune CI",
  unknown: "CI inconnue",
};

const CI_STYLES: Record<GitHubCiState, string> = {
  success: "border-success/30 bg-success/10 text-emerald-700",
  failure: "border-danger/30 bg-danger/10 text-red-600",
  pending: "border-warning/30 bg-warning/10 text-amber-700",
  none: "border-white/70 bg-white/60 text-muted",
  unknown: "border-white/70 bg-white/60 text-muted",
};

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-white/70 bg-white/50 px-4 py-3">
      <p className="text-meta text-faint">{label}</p>
      <p className="mt-0.5 text-body font-medium text-foreground">{value}</p>
    </div>
  );
}

function fallbackMessage(summary: GitHubHomeSummary) {
  switch (summary.status) {
    case "unconfigured":
      return summary.repositoryCount > 0
        ? "GitHub n'est pas configuré : les dépôts liés restent visibles, mais PR et CI sont indisponibles."
        : "GitHub n'est pas configuré (GITHUB_TOKEN absent).";
    case "error":
      return "GitHub est momentanément indisponible. Le reste de l'accueil n'est pas affecté.";
    case "empty":
      return "Aucun dépôt lié. Rattachez un dépôt GitHub depuis la fiche d'un projet.";
    default:
      return null;
  }
}

export function HomeGitHubCard({ summary }: HomeGitHubCardProps) {
  const message = fallbackMessage(summary);
  const showLive = summary.status === "ok";

  return (
    <section className="glass-card p-4 sm:p-5" aria-labelledby="home-github-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="inline-flex size-9 items-center justify-center rounded-xl bg-primary/12 text-primary">
            <GitBranch className="size-4" aria-hidden="true" strokeWidth={1.75} />
          </span>
          <div>
            <h2 id="home-github-title" className="text-section text-foreground">
              Repos & PR
            </h2>
            <p className="mt-1 text-body text-muted">
              {summary.repositoryCount} dépôt{summary.repositoryCount > 1 ? "s" : ""} lié
              {summary.repositoryCount > 1 ? "s" : ""}
              {summary.failedRepositoryCount > 0 && showLive
                ? ` · ${summary.failedRepositoryCount} en erreur`
                : ""}
            </p>
          </div>
        </div>
        <Link href="/github" className="text-meta font-medium text-primary hover:text-primary-hover">
          Ouvrir GitHub →
        </Link>
      </div>

      {message ? (
        <p className="mt-4 text-meta text-muted" role={summary.status === "error" ? "status" : undefined}>
          {message}
        </p>
      ) : null}

      {showLive ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Dépôts liés" value={String(summary.repositoryCount)} />
          <Stat
            label="PR ouvertes"
            value={String(summary.openPullRequests)}
          />
          <div className="rounded-2xl border border-white/70 bg-white/50 px-4 py-3">
            <p className="text-meta text-faint">Statut CI global</p>
            <p className="mt-1">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-badge font-semibold tracking-wide uppercase ${CI_STYLES[summary.ci]}`}
              >
                <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
                {CI_LABELS[summary.ci]}
              </span>
            </p>
          </div>
          <div className="rounded-2xl border border-white/70 bg-white/50 px-4 py-3">
            <p className="text-meta text-faint">Dernier commit</p>
            {summary.lastCommit ? (
              <>
                <a
                  href={summary.lastCommit.url}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-0.5 block truncate text-body font-medium text-foreground hover:text-primary"
                  title={summary.lastCommit.message}
                >
                  {summary.lastCommit.message}
                </a>
                <p className="mt-0.5 truncate font-mono text-meta text-muted">
                  {summary.lastCommit.repository} · {summary.lastCommit.shortSha} ·{" "}
                  {formatDateTime(summary.lastCommit.committedAt)}
                </p>
              </>
            ) : (
              <p className="mt-0.5 text-body text-muted">—</p>
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}
