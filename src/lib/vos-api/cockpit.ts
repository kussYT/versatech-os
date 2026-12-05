import "server-only";

import type { SessionUser } from "@/lib/auth/types";
import { authorizeVosActor, type ApiGrant } from "./access";
import { loadCockpitSource, type CockpitScope, type CockpitSources } from "./cockpit-sources";
import { toVosCockpit, type VosCockpit } from "./cockpit-view";
import { fromService, vosSuccess, type VosResult } from "./http";

/**
 * Lecture « Cockpit » : rendez-vous du jour, tâches, tickets Plane actifs, PR/CI, alertes sites,
 * compteurs monitoring HTTP/SSL et espace disque du hôte (HUD widget).
 * L'instant est celui du serveur : le client ne choisit pas le jour (Europe/Paris).
 * Un jeton ne voit que les projets de son périmètre ; une session n'est pas filtrée.
 */
export async function readCockpitForApi(input: {
  actor: SessionUser | null;
  grant?: ApiGrant | null;
  now?: Date;
  sources?: CockpitSources;
}): Promise<VosResult<VosCockpit>> {
  const auth = authorizeVosActor(input.actor, "cockpit.read", input.grant);
  if (!auth.ok) {
    return fromService(auth);
  }

  const now = input.now ?? new Date();
  const scope: CockpitScope =
    auth.data.kind === "integration"
      ? { actorId: null, projectIds: auth.data.grant.projectIds }
      : { actorId: auth.data.user.id, projectIds: null };

  return vosSuccess(toVosCockpit(await loadCockpitSource(scope, now, input.sources), now));
}
