import { requireVosActor, vosDependencyResponse, vosResponse } from "@/lib/vos-api/respond";
import { readTodayForApi } from "@/lib/vos-api/today";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const gate = await requireVosActor(request);
    if (!gate.ok) {
      return gate.response;
    }
    return vosResponse(await readTodayForApi({ actor: gate.actor, grant: gate.grant }));
  } catch (error) {
    return vosDependencyResponse("vos-api.today", error);
  }
}
