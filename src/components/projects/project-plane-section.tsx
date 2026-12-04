"use client";

import { useActionState } from "react";
import { Link2 } from "lucide-react";
import { linkPlaneProject, unlinkPlaneProject } from "@/actions/plane";
import { PlaneTicketList } from "@/components/plane/plane-ticket-list";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, controlClassName } from "@/components/ui/field";
import { idleActionResult } from "@/lib/crm/action-result";
import {
  SENSITIVE_ACTION_CONFIRMS,
  preventUnconfirmedSubmit,
} from "@/lib/crm/confirm-sensitive-action";
import type { ProjectPlaneSnapshot } from "@/lib/queries/plane";

type ProjectPlaneSectionProps = {
  projectId: string;
  plane: ProjectPlaneSnapshot;
};

export function ProjectPlaneSection({ projectId, plane }: ProjectPlaneSectionProps) {
  const linked = plane.planeProjectId !== null;
  const label = plane.planeIdentifier ?? "Plane";

  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-section text-foreground">Plane</h2>
          <p className="mt-1 text-meta text-muted">
            {linked
              ? "Tickets Ready for Agent, In Progress et In Review, en lecture seule."
              : "Liez ce projet à un projet Plane pour suivre ses tickets actifs."}
          </p>
        </div>
        {linked ? (
          <div className="flex shrink-0 items-center gap-2">
            {plane.planeProjectUrl ? (
              <a
                href={plane.planeProjectUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 font-mono text-badge font-semibold text-primary hover:text-primary-hover"
              >
                {label}
              </a>
            ) : (
              <span className="rounded-full border border-white/70 bg-white/60 px-2 py-0.5 font-mono text-badge font-semibold text-muted">
                {label}
              </span>
            )}
            <UnlinkPlaneButton projectId={projectId} label={label} />
          </div>
        ) : null}
      </div>

      {!plane.configured ? (
        <p className="mt-4 rounded-xl border border-white/70 bg-white/50 px-4 py-3 text-meta text-muted">
          Définissez <span className="font-mono text-foreground">PLANE_API_KEY</span> et{" "}
          <span className="font-mono text-foreground">PLANE_WORKSPACE_SLUG</span> côté serveur pour
          lier un projet Plane et afficher ses tickets.
        </p>
      ) : plane.error ? (
        <p className="mt-4 text-meta text-danger" role="alert">
          {plane.error}
        </p>
      ) : !linked ? (
        <LinkPlaneForm projectId={projectId} plane={plane} />
      ) : plane.tickets.length === 0 ? (
        <EmptyState
          icon={Link2}
          title="Aucun ticket actif"
          description="Aucun ticket Ready for Agent, In Progress ou In Review pour ce projet Plane."
        />
      ) : (
        <div className="mt-4">
          <PlaneTicketList tickets={plane.tickets} />
          {plane.pullRequestsWarning ? (
            <p className="mt-2 text-meta text-muted">{plane.pullRequestsWarning}</p>
          ) : null}
        </div>
      )}
    </Card>
  );
}

function LinkPlaneForm({
  projectId,
  plane,
}: {
  projectId: string;
  plane: ProjectPlaneSnapshot;
}) {
  const [state, formAction, pending] = useActionState(linkPlaneProject, idleActionResult);
  const firstError = (key: string) => state.fieldErrors?.[key]?.[0];

  return (
    <form action={formAction} className="mt-4 space-y-3">
      <input type="hidden" name="projectId" value={projectId} />
      {state.message && !state.ok ? (
        <p
          className="rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-meta text-danger"
          role="alert"
        >
          {state.message}
        </p>
      ) : null}
      <Field
        label="Projet Plane"
        htmlFor="plane-project"
        hint="Projets du workspace Plane configuré"
        error={firstError("planeProjectId")}
      >
        <select
          id="plane-project"
          name="planeProjectId"
          required
          disabled={pending || plane.availableProjects.length === 0}
          defaultValue=""
          className={controlClassName}
        >
          <option value="" disabled>
            {plane.availableProjects.length === 0
              ? "Aucun projet Plane disponible"
              : "Choisir un projet Plane"}
          </option>
          {plane.availableProjects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.identifier} · {project.name}
            </option>
          ))}
        </select>
      </Field>
      <div className="flex justify-end">
        <Button type="submit" size="sm" disabled={pending || plane.availableProjects.length === 0}>
          {pending ? "Liaison…" : "Lier à Plane"}
        </Button>
      </div>
    </form>
  );
}

function UnlinkPlaneButton({ projectId, label }: { projectId: string; label: string }) {
  const [state, formAction, pending] = useActionState(unlinkPlaneProject, idleActionResult);

  return (
    <form
      action={formAction}
      onSubmit={preventUnconfirmedSubmit(SENSITIVE_ACTION_CONFIRMS.unlinkPlane(label))}
    >
      <input type="hidden" name="projectId" value={projectId} />
      <Button type="submit" size="sm" variant="ghost" disabled={pending}>
        {pending ? "Retrait…" : "Retirer"}
      </Button>
      {state.message && !state.ok ? (
        <p className="mt-1 text-meta text-danger" role="alert">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
