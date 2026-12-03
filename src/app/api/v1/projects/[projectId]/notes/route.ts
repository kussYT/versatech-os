import { addProjectNoteForApi } from "@/lib/vos-api/notes";
import { requireVosActor, readJsonBody, vosDependencyResponse, vosResponse } from "@/lib/vos-api/respond";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  try {
    const gate = await requireVosActor(request);
    if (!gate.ok) {
      return gate.response;
    }
    const body = await readJsonBody(request);
    if (!body.ok) {
      return body.response;
    }
    const { projectId } = await context.params;
    return vosResponse(
      await addProjectNoteForApi({ actor: gate.actor, grant: gate.grant, projectId, body: body.value }),
    );
  } catch (error) {
    return vosDependencyResponse("vos-api.notes", error);
  }
}
