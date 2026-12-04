import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { PersonalTaskButton } from "@/components/projects/personal-task-button";
import { TaskBoard } from "@/components/projects/task-board";
import { listOpenTasks } from "@/lib/queries/projects";
import { parseTaskScope } from "@/lib/services/tasks/scope";

export const metadata: Metadata = {
  title: "Tâches",
};

export const dynamic = "force-dynamic";

export default async function TachesPage({ searchParams }: PageProps<"/taches">) {
  const params = await searchParams;
  const scope = parseTaskScope(params.portee);
  const tasks = await listOpenTasks(scope);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tâches"
        description="Tâches ouvertes des projets et vos tâches perso, du retard aux échéances à venir."
        actions={<PersonalTaskButton />}
        meta={
          tasks.length === 0
            ? "Aucune tâche ouverte"
            : `${tasks.length} tâche${tasks.length > 1 ? "s" : ""} ouverte${tasks.length > 1 ? "s" : ""}`
        }
      />
      <TaskBoard tasks={tasks} scope={scope} />
    </div>
  );
}
