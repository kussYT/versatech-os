"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { ProjectProgress } from "@/components/projects/project-progress";
import { ProjectStatusBadge } from "@/components/projects/project-status-badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { controlClassName } from "@/components/ui/field";
import { PROJECT_STATUS_LABELS, PROJECT_STATUSES } from "@/lib/crm/constants";
import { formatDate } from "@/lib/crm/form-data";
import type { ProjectListItem } from "@/lib/queries/projects";
import { cn } from "@/lib/cn";

type ProjectExplorerProps = {
  projects: ProjectListItem[];
};

export function ProjectExplorer({ projects }: ProjectExplorerProps) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [clientId, setClientId] = useState("all");
  const [filtersOpen, setFiltersOpen] = useState(false);

  const clients = useMemo(() => {
    const map = new Map<string, string>();
    for (const project of projects) {
      map.set(project.company.id, project.company.name);
    }
    return [...map.entries()].sort((left, right) =>
      left[1].localeCompare(right[1], "fr"),
    );
  }, [projects]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return projects.filter((project) => {
      if (status !== "all" && project.status !== status) {
        return false;
      }
      if (clientId !== "all" && project.company.id !== clientId) {
        return false;
      }
      if (!needle) {
        return true;
      }
      const haystack = [
        project.name,
        project.company.name,
        project.nextMilestone?.name,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [clientId, projects, query, status]);

  if (projects.length === 0) {
    return (
      <Card className="px-5">
        <EmptyState
          title="Aucun projet"
          description="Créez un projet depuis la fiche d'un client."
        />
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative block min-w-[12rem] flex-1">
          <span className="sr-only">Rechercher</span>
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Projet, client"
            className={cn(controlClassName, "pl-9")}
          />
        </label>
        <button
          type="button"
          className={cn(
            "rounded-full border px-3 py-2 text-meta font-medium transition-colors",
            filtersOpen
              ? "border-primary/40 bg-[#dae6ff] text-foreground"
              : "border-border bg-white/70 text-muted hover:text-foreground",
          )}
          aria-pressed={filtersOpen}
          onClick={() => setFiltersOpen((open) => !open)}
        >
          Filtrer
        </button>
      </div>

      {filtersOpen ? (
        <Card className="grid gap-3 p-4 sm:grid-cols-2">
          <label className="block">
            <span className="sr-only">Statut</span>
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className={controlClassName}
            >
              <option value="all">Statut · tous</option>
              {PROJECT_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {PROJECT_STATUS_LABELS[value]}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="sr-only">Client</span>
            <select
              value={clientId}
              onChange={(event) => setClientId(event.target.value)}
              className={controlClassName}
            >
              <option value="all">Client · tous</option>
              {clients.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </Card>
      ) : null}

      {filtered.length === 0 ? (
        <Card className="px-5">
          <EmptyState title="Aucun résultat" description="Aucun projet ne correspond aux filtres." />
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((project) => (
            <Link
              key={project.id}
              href={`/projets/${project.id}`}
              className="glass-card vos-list-card-hover flex flex-col gap-3 p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <h3 className="min-w-0 truncate text-body font-semibold text-foreground">
                  {project.name}
                </h3>
                <ProjectStatusBadge status={project.status} />
              </div>
              <p className="text-meta text-muted">{project.company.name}</p>
              <ProjectProgress value={project.progress} />
              <div className="mt-auto flex items-center justify-between gap-2 border-t border-border/50 pt-3 text-meta">
                <span className="truncate text-muted">
                  {project.nextMilestone?.name ?? "Prochain jalon —"}
                </span>
                <strong className="shrink-0 font-semibold text-foreground">
                  {project.nextMilestone?.dueAt
                    ? formatDate(project.nextMilestone.dueAt)
                    : project.dueDate
                      ? formatDate(project.dueDate)
                      : "—"}
                </strong>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
