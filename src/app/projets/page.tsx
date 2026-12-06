import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { MotionGroup, PageEnter } from "@/components/motion/animate-in";
import { ProjectExplorer } from "@/components/projects/project-explorer";
import { listProjects } from "@/lib/queries/projects";

export const metadata: Metadata = {
  title: "Projets",
};

export const dynamic = "force-dynamic";

export default async function ProjetsPage() {
  const projects = await listProjects();

  return (
    <PageEnter className="mx-auto max-w-[92rem] space-y-6">
      <MotionGroup index={0} as="header">
        <PageHeader
          meta="Livraison"
          title="Projets"
          description="L’avancement et le prochain jalon, sans ouvrir chaque dossier."
        />
      </MotionGroup>
      <MotionGroup index={1}>
        <ProjectExplorer projects={projects} />
      </MotionGroup>
    </PageEnter>
  );
}
