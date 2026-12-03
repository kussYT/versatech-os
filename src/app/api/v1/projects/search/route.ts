import { searchProjectsForApi } from "@/lib/vos-api/search";
import { requireVosActor, vosDependencyResponse, vosResponse } from "@/lib/vos-api/respond";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const gate = await requireVosActor(request);
    if (!gate.ok) {
      return gate.response;
    }
    const query = new URL(request.url).searchParams.get("q") ?? "";
    return vosResponse(await searchProjectsForApi({ actor: gate.actor, grant: gate.grant, query }));
  } catch (error) {
    return vosDependencyResponse("vos-api.search", error);
  }
}
