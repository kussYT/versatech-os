import { readCockpitForApi } from "@/lib/vos-api/cockpit";
import { requireVosActor, vosDependencyResponse, vosResponse } from "@/lib/vos-api/respond";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const gate = await requireVosActor(request);
    if (!gate.ok) {
      return gate.response;
    }
    return vosResponse(await readCockpitForApi({ actor: gate.actor, grant: gate.grant }));
  } catch (error) {
    return vosDependencyResponse("vos-api.cockpit", error);
  }
}
