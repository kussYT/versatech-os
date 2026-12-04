import Link from "next/link";
import { PriorityBadge } from "@/components/ui/priority-badge";
import { PRIORITY_LABELS } from "@/lib/crm/constants";
import { formatDateTime } from "@/lib/crm/form-data";
import { dueBucket } from "@/lib/dates";
import type { TaskListItem } from "@/lib/queries/projects";
import { cn } from "@/lib/cn";

type HomePersonalTasksProps = {
  tasks: TaskListItem[];
};

function dueLabel(task: TaskListItem): { text: string; late: boolean } | null {
  if (!task.dueAt) {
    return null;
  }
  const bucket = dueBucket(new Date(task.dueAt));
  if (bucket === "overdue") {
    return { text: `En retard · ${formatDateTime(task.dueAt)}`, late: true };
  }
  if (bucket === "today") {
    return { text: `Aujourd'hui · ${formatDateTime(task.dueAt)}`, late: false };
  }
  return { text: formatDateTime(task.dueAt), late: false };
}

export function HomePersonalTasks({ tasks }: HomePersonalTasksProps) {
  return (
    <section className="glass-card flex h-full flex-col p-4 sm:p-5" aria-label="Tâches perso">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-section text-foreground">Mes tâches perso</h2>
        <Link
          href="/taches?portee=personal"
          className="text-meta font-medium text-primary hover:text-primary-hover"
        >
          Voir tout →
        </Link>
      </div>

      {tasks.length === 0 ? (
        <div className="mt-6 flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-border/80 bg-white/40 px-3 py-8 text-center">
          <p className="text-body font-medium text-foreground">Aucune tâche perso urgente</p>
          <p className="mt-1 text-meta text-muted">
            Les tâches perso urgentes ou du jour apparaîtront ici.
          </p>
        </div>
      ) : (
        <ul className="mt-4 flex-1 space-y-2">
          {tasks.map((task) => {
            const due = dueLabel(task);
            return (
              <li
                key={task.id}
                className="flex items-start gap-3 rounded-2xl px-1.5 py-2 transition-colors duration-hover hover:bg-white/55"
              >
                <div className="min-w-0 flex-1">
                  <Link
                    href="/taches?portee=personal"
                    className="text-body font-medium text-foreground hover:text-primary"
                  >
                    {task.title}
                  </Link>
                  {due ? (
                    <p className={cn("mt-0.5 truncate text-meta", due.late ? "text-danger" : "text-muted")}>
                      {due.text}
                    </p>
                  ) : null}
                </div>
                <PriorityBadge
                  priority={task.priority.toLowerCase() as "low" | "normal" | "medium" | "high" | "urgent"}
                  label={PRIORITY_LABELS[task.priority]}
                />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
