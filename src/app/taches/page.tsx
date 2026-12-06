import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { MotionGroup, PageEnter } from "@/components/motion/animate-in";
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
    <PageEnter className="mx-auto max-w-3xl space-y-6">
      <MotionGroup index={0} as="header">
        <PageHeader
          meta={
            tasks.length === 0
              ? "Actions · aucune ouverte"
              : `Actions · ${tasks.length} ouverte${tasks.length > 1 ? "s" : ""}`
          }
          title="Tâches"
          description="Décide de la prochaine action, puis coche ce qui est fait."
          actions={<PersonalTaskButton />}
        />
      </MotionGroup>
      <MotionGroup index={1}>
        <TaskBoard tasks={tasks} scope={scope} />
      </MotionGroup>
    </PageEnter>
  );
}
