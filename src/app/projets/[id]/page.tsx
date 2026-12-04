import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProjectHub } from "@/components/projects/project-hub";
import { getGitHubProjectSnapshot, getProjectRepositorySuggestions } from "@/lib/queries/github";
import { listPaymentFormOptions } from "@/lib/queries/payments";
import { loadProjectPlane } from "@/lib/queries/plane";
import { getProjectDetail } from "@/lib/queries/projects";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: PageProps<"/projets/[id]">): Promise<Metadata> {
  const { id } = await params;
  const project = await getProjectDetail(id);
  return { title: project?.name ?? "Projet" };
}

export default async function ProjectPage({
  params,
}: PageProps<"/projets/[id]">) {
  const { id } = await params;
  const project = await getProjectDetail(id);

  if (!project) {
    notFound();
  }

  const [github, suggestions, paymentOptions, plane] = await Promise.all([
    getGitHubProjectSnapshot(project.repositories),
    getProjectRepositorySuggestions({
      name: project.name,
      companyName: project.company.name,
      linkedRepositoryCount: project.repositories.length,
    }),
    listPaymentFormOptions({ companyId: project.company.id, projectId: project.id }),
    loadProjectPlane(project),
  ]);

  return (
    <ProjectHub
      project={project}
      github={github}
      repositorySuggestions={suggestions}
      plane={plane}
      paymentOptions={paymentOptions}
    />
  );
}
