import { formatDateTime } from "@/lib/crm/form-data";
import type { GitHubCiState, GitHubPullRequest } from "@/lib/integrations/github-pulls";

type PullRequestListProps = {
  pullRequests: GitHubPullRequest[];
  error: string | null;
  live: "ok" | "unconfigured" | "error";
};

export function PullRequestList({ pullRequests, error, live }: PullRequestListProps) {
  return (
    <div className="mt-4 border-t border-border/60 pt-4">
      <h3 className="text-meta font-medium tracking-[0.08em] text-muted uppercase">
        Pull requests ouvertes
      </h3>
      {pullRequests.length === 0 ? (
        <p className="mt-2 text-meta text-muted">
          {live === "unconfigured"
            ? "Les pull requests apparaîtront lorsque GitHub sera configuré."
            : live === "error"
              ? "Impossible de charger les pull requests."
              : error
                ? error
                : "Aucune pull request ouverte."}
        </p>
      ) : (
        <ol className="mt-2 space-y-2">
          {pullRequests.map((pull) => (
            <li
              key={pull.number}
              className="flex flex-col gap-2 rounded-xl border border-white/70 bg-white/50 px-4 py-3 sm:flex-row sm:items-start sm:justify-between"
            >
              <div className="min-w-0">
                <a
                  href={pull.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-body text-foreground hover:text-primary"
                >
                  #{pull.number} {pull.title}
                </a>
                <p className="mt-1 text-meta text-muted">
                  <span className="font-mono">{pull.branch}</span>
                  {pull.author ? ` · ${pull.author}` : ""}
                  {pull.draft ? " · brouillon" : ""}
                  {" · "}
                  {formatDateTime(pull.updatedAt)}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <CiBadge state={pull.ci.state} failed={pull.ci.failed} pending={pull.ci.pending} />
                <ReviewBadge reviews={pull.reviews} />
                {pull.plane ? (
                  <a
                    href={pull.plane.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 font-mono text-badge font-semibold text-primary hover:text-primary-hover"
                  >
                    {pull.plane.identifier}
                  </a>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      )}
      {pullRequests.length > 0 && error ? (
        <p className="mt-2 text-meta text-muted">{error}</p>
      ) : null}
    </div>
  );
}

const CI_STYLES: Record<GitHubCiState, string> = {
  success: "border-success/30 bg-success/10 text-emerald-700",
  failure: "border-danger/30 bg-danger/10 text-red-600",
  pending: "border-warning/30 bg-warning/10 text-amber-700",
  none: "border-white/70 bg-white/60 text-muted",
  unknown: "border-white/70 bg-white/60 text-muted",
};

function ciLabel(state: GitHubCiState, failed: number, pending: number) {
  switch (state) {
    case "success":
      return "CI OK";
    case "failure":
      return failed > 1 ? `CI ${failed} échecs` : "CI échec";
    case "pending":
      return pending > 1 ? `CI ${pending} en cours` : "CI en cours";
    case "none":
      return "Sans CI";
    default:
      return "CI inconnue";
  }
}

function CiBadge({
  state,
  failed,
  pending,
}: {
  state: GitHubCiState;
  failed: number;
  pending: number;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-badge font-semibold ${CI_STYLES[state]}`}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      {ciLabel(state, failed, pending)}
    </span>
  );
}

function ReviewBadge({ reviews }: { reviews: GitHubPullRequest["reviews"] }) {
  if (!reviews) {
    return (
      <span className="inline-flex items-center rounded-full border border-white/70 bg-white/60 px-2 py-0.5 text-badge font-semibold text-muted">
        Reviews inconnues
      </span>
    );
  }

  const changes = reviews.changesRequested > 0;
  const style = changes
    ? "border-danger/30 bg-danger/10 text-red-600"
    : reviews.approved > 0
      ? "border-success/30 bg-success/10 text-emerald-700"
      : "border-white/70 bg-white/60 text-muted";
  const label = changes
    ? `${reviews.changesRequested} modif. demandée${reviews.changesRequested > 1 ? "s" : ""}`
    : reviews.approved > 0
      ? `${reviews.approved} approbation${reviews.approved > 1 ? "s" : ""}`
      : "Aucune review";

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-badge font-semibold ${style}`}
    >
      {label}
    </span>
  );
}
