"use client";

import { useActionState } from "react";
import { Lock, Sparkles } from "lucide-react";
import { associateGitHubRepository } from "@/actions/repositories";
import { Button } from "@/components/ui/button";
import { idleActionResult } from "@/lib/crm/action-result";
import type {
  GitHubRepositorySuggestion,
  RepositorySuggestions,
} from "@/lib/integrations/github-repo-match";

type RepositorySuggestionsPanelProps = {
  projectId: string;
  suggestions: RepositorySuggestions;
};

export function RepositorySuggestionsPanel({
  projectId,
  suggestions,
}: RepositorySuggestionsPanelProps) {
  if (suggestions.suggestions.length === 0) {
    return null;
  }

  return (
    <section
      aria-labelledby="repository-suggestions-title"
      className="mt-4 rounded-xl border border-primary/20 bg-primary/5 px-4 py-4"
    >
      <div className="flex items-start gap-2">
        <Sparkles className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
        <div>
          <h3 id="repository-suggestions-title" className="text-body font-medium text-foreground">
            {suggestions.needsChoice ? "Plusieurs dépôts correspondent" : "Dépôt suggéré"}
          </h3>
          <p className="mt-1 text-meta text-muted">
            {suggestions.needsChoice
              ? "Choisissez le bon dépôt : rien n'est associé tant que vous ne confirmez pas."
              : "Nom proche du projet. Rien n'est associé tant que vous ne confirmez pas."}
          </p>
        </div>
      </div>
      <ul className="mt-3 space-y-2">
        {suggestions.suggestions.map((suggestion) => (
          <li key={`${suggestion.owner}/${suggestion.name}`}>
            <SuggestionRow projectId={projectId} suggestion={suggestion} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function SuggestionRow({
  projectId,
  suggestion,
}: {
  projectId: string;
  suggestion: GitHubRepositorySuggestion;
}) {
  const fullName = `${suggestion.owner}/${suggestion.name}`;
  const [state, formAction, pending] = useActionState(
    associateGitHubRepository,
    idleActionResult,
  );

  return (
    <form
      action={formAction}
      className="flex flex-col gap-3 rounded-lg border border-white/70 bg-white/60 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="repository" value={fullName} />
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={suggestion.url}
            target="_blank"
            rel="noreferrer"
            className="font-mono text-body text-foreground hover:text-primary break-all"
          >
            {fullName}
          </a>
          <span className="inline-flex items-center rounded-full border border-white/70 bg-white/60 px-2 py-0.5 text-badge font-semibold tracking-wide text-muted uppercase">
            {suggestion.reason === "exact" ? "Nom identique" : "Nom proche"}
          </span>
          {suggestion.isPrivate ? (
            <span className="inline-flex items-center gap-1 text-meta text-muted">
              <Lock className="size-3" aria-hidden="true" />
              Privé
            </span>
          ) : null}
          {suggestion.archived ? (
            <span className="text-meta text-muted">Archivé</span>
          ) : null}
        </div>
        {suggestion.description ? (
          <p className="mt-1 text-meta text-muted">{suggestion.description}</p>
        ) : null}
        {state.message && !state.ok ? (
          <p className="mt-1 text-meta text-danger" role="alert">
            {state.message}
          </p>
        ) : null}
      </div>
      <Button
        type="submit"
        size="sm"
        disabled={pending}
        aria-label={`Associer ${fullName} à ce projet`}
      >
        {pending ? "Association…" : "Associer"}
      </Button>
    </form>
  );
}
