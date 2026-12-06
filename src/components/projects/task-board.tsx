"use client";

import { useState } from "react";
import Link from "next/link";
import { TaskStatusActions } from "@/components/projects/task-status-actions";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PriorityBadge } from "@/components/ui/priority-badge";
import { PRIORITY_LABELS } from "@/lib/crm/constants";
import { formatDateTime } from "@/lib/crm/form-data";
import { cn } from "@/lib/cn";
import { dueBucket } from "@/lib/dates";
import type { TaskListItem } from "@/lib/queries/projects";
import {
  TASK_SCOPES,
  TASK_SCOPE_LABELS,
  isPersonalTask,
  type TaskScope,
} from "@/lib/services/tasks/scope";

type TaskBucket = "overdue" | "today" | "upcoming" | "undated";

const PRIMARY_SECTIONS: { bucket: TaskBucket; title: string; empty: string }[] = [
  { bucket: "overdue", title: "En retard", empty: "Aucune tâche en retard." },
  { bucket: "today", title: "Aujourd'hui", empty: "Aucune tâche prévue aujourd'hui." },
];

const SECONDARY_SECTIONS: { bucket: TaskBucket; title: string; empty: string }[] = [
  { bucket: "upcoming", title: "À venir", empty: "Aucune tâche à venir." },
  { bucket: "undated", title: "Sans échéance", empty: "Aucune tâche sans date." },
];

function bucketFor(task: TaskListItem): TaskBucket {
  if (!task.dueAt) {
    return "undated";
  }

  return dueBucket(new Date(task.dueAt));
}

type TaskBoardProps = {
  tasks: TaskListItem[];
  scope?: TaskScope;
};

function ScopeFilter({ scope }: { scope: TaskScope }) {
  return (
    <nav aria-label="Filtrer les tâches" className="flex flex-wrap gap-2">
      {TASK_SCOPES.map((value) => (
        <Link
          key={value}
          href={value === "all" ? "/taches" : `/taches?portee=${value}`}
          aria-current={value === scope ? "page" : undefined}
          className={cn(
            "rounded-full px-3 py-1.5 text-meta font-medium transition-colors duration-hover",
            value === scope
              ? "bg-primary text-white"
              : "bg-white/60 text-muted hover:bg-white hover:text-foreground",
          )}
        >
          {TASK_SCOPE_LABELS[value]}
        </Link>
      ))}
    </nav>
  );
}

const EMPTY_DESCRIPTIONS: Record<TaskScope, string> = {
  all: "Créez une tâche perso ou depuis la fiche d'un projet.",
  personal: "Créez une tâche perso avec « Nouvelle tâche perso » ou le menu +.",
  project: "Créez des tâches depuis la fiche d'un projet.",
};

function TaskSection({
  section,
  items,
}: {
  section: { bucket: TaskBucket; title: string; empty: string };
  items: TaskListItem[];
}) {
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-section text-foreground">{section.title}</h2>
        <p className="text-meta tabular-nums text-muted">{items.length}</p>
      </div>
      {items.length === 0 ? (
        <EmptyState title={section.empty} />
      ) : (
        <ul className="mt-4 space-y-2">
          {items.map((task) => (
            <TaskRow key={task.id} task={task} />
          ))}
        </ul>
      )}
    </Card>
  );
}

export function TaskBoard({ tasks, scope = "all" }: TaskBoardProps) {
  const [showAll, setShowAll] = useState(false);
  const [showScope, setShowScope] = useState(scope !== "all");

  const board: Record<TaskBucket, TaskListItem[]> = {
    overdue: [],
    today: [],
    upcoming: [],
    undated: [],
  };

  for (const task of tasks) {
    board[bucketFor(task)].push(task);
  }

  const secondaryCount = board.upcoming.length + board.undated.length;

  if (tasks.length === 0) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="rounded-full border border-border bg-white/70 px-3 py-1.5 text-meta font-medium text-muted"
            aria-pressed={showScope}
            onClick={() => setShowScope((open) => !open)}
          >
            Portée
          </button>
        </div>
        {showScope ? <ScopeFilter scope={scope} /> : null}
        <Card className="px-5">
          <EmptyState title="Aucune tâche ouverte" description={EMPTY_DESCRIPTIONS[scope]} />
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={cn(
            "rounded-full border px-3 py-1.5 text-meta font-medium transition-colors",
            showScope
              ? "border-primary/40 bg-[#dae6ff] text-foreground"
              : "border-border bg-white/70 text-muted",
          )}
          aria-pressed={showScope}
          onClick={() => setShowScope((open) => !open)}
        >
          Portée
        </button>
        {secondaryCount > 0 ? (
          <button
            type="button"
            className={cn(
              "rounded-full border px-3 py-1.5 text-meta font-medium transition-colors",
              showAll
                ? "border-primary/40 bg-[#dae6ff] text-foreground"
                : "border-border bg-white/70 text-muted",
            )}
            aria-pressed={showAll}
            onClick={() => setShowAll((open) => !open)}
          >
            Tout afficher
          </button>
        ) : null}
      </div>

      {showScope ? <ScopeFilter scope={scope} /> : null}

      {PRIMARY_SECTIONS.map((section) => (
        <TaskSection key={section.bucket} section={section} items={board[section.bucket]} />
      ))}

      {showAll
        ? SECONDARY_SECTIONS.map((section) => (
            <TaskSection key={section.bucket} section={section} items={board[section.bucket]} />
          ))
        : null}
    </div>
  );
}

function TaskRow({ task }: { task: TaskListItem }) {
  const personal = isPersonalTask(task);
  const href = task.project
    ? `/projets/${task.project.id}`
    : task.company
      ? `/entreprises/${task.company.id}`
      : "/taches";

  return (
    <li className="rounded-xl border border-white/70 bg-white/50 px-4 py-3">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Link href={href} className="text-body font-medium text-foreground hover:text-primary">
              {task.title}
            </Link>
            <PriorityBadge
              priority={task.priority.toLowerCase() as "low" | "normal" | "medium" | "high" | "urgent"}
              label={PRIORITY_LABELS[task.priority]}
            />
          </div>
          <p className="mt-1 text-meta text-muted">
            {personal
              ? "Perso"
              : `${task.project?.name ?? "Sans projet"}${task.company ? ` · ${task.company.name}` : ""}`}
          </p>
          {task.dueAt ? (
            <p className="mt-1 font-mono text-meta text-faint">{formatDateTime(task.dueAt)}</p>
          ) : null}
        </div>
        <TaskStatusActions taskId={task.id} status={task.status} />
      </div>
    </li>
  );
}
