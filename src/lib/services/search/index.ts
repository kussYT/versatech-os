import "server-only";

export { SearchService, searchProjects, searchWorkspace } from "./service";
export type { ProjectSearchResult, SearchWorkspaceInput } from "./service";
export type { ProjectSearchStore } from "@/lib/queries/project-search";
