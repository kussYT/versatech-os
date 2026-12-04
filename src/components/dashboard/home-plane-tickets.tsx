import { PlaneTicketList } from "@/components/plane/plane-ticket-list";
import { loadHomePlaneTickets } from "@/lib/queries/plane";

export async function HomePlaneTickets() {
  const plane = await loadHomePlaneTickets();

  return (
    <section className="glass-card flex h-full flex-col p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-section text-foreground">Tickets Plane en cours</h2>
        {plane.state === "ok" && plane.tickets.length > 0 ? (
          <span className="text-meta tabular-nums text-muted">{plane.tickets.length}</span>
        ) : null}
      </div>

      {plane.state === "unconfigured" ? (
        <Message
          title="Plane non configuré"
          description="Définissez PLANE_API_KEY et PLANE_WORKSPACE_SLUG côté serveur pour afficher les tickets."
        />
      ) : plane.state === "error" ? (
        <Message title="Tickets Plane indisponibles" description={plane.message} alert />
      ) : plane.tickets.length === 0 ? (
        <Message
          title="Aucun ticket actif"
          description="Les tickets Ready for Agent, In Progress et In Review apparaîtront ici."
        />
      ) : (
        <div className="mt-4 flex-1">
          <PlaneTicketList tickets={plane.tickets} />
          {plane.pullRequestsWarning ? (
            <p className="mt-2 text-meta text-muted">{plane.pullRequestsWarning}</p>
          ) : null}
        </div>
      )}
    </section>
  );
}

export function HomePlaneTicketsFallback() {
  return (
    <section className="glass-card flex h-full flex-col p-4 sm:p-5" aria-busy="true">
      <h2 className="text-section text-foreground">Tickets Plane en cours</h2>
      <p className="mt-4 text-meta text-muted">Chargement…</p>
    </section>
  );
}

function Message({
  title,
  description,
  alert,
}: {
  title: string;
  description: string;
  alert?: boolean;
}) {
  return (
    <div
      className="mt-6 flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-border/80 bg-white/40 px-3 py-8 text-center"
      role={alert ? "alert" : undefined}
    >
      <p className="text-body font-medium text-foreground">{title}</p>
      <p className="mt-1 text-meta text-muted">{description}</p>
    </div>
  );
}
