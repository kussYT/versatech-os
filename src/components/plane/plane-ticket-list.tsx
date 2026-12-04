import Link from "next/link";
import { ExternalLink, GitPullRequest } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  PLANE_STATUS_LABELS,
  type PlaneBoardStatus,
  type PlaneTicketView,
} from "@/lib/integrations/plane-tickets";

export type PlaneTicketRow = PlaneTicketView & {
  linkedProject?: { id: string; name: string } | null;
};

const STATUS_STYLES: Record<PlaneBoardStatus, string> = {
  "Ready for Agent": "border-white/70 bg-white/60 text-muted",
  "In Progress": "border-primary/30 bg-primary/10 text-primary",
  "In Review": "border-purple/30 bg-purple/15 text-purple",
};

export function PlaneTicketList({ tickets }: { tickets: PlaneTicketRow[] }) {
  return (
    <ul className="space-y-2">
      {tickets.map((ticket) => (
        <li
          key={ticket.key}
          className="rounded-xl border border-white/70 bg-white/50 px-3 py-2.5"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <a
                href={ticket.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex max-w-full items-start gap-1.5 text-body font-medium text-foreground hover:text-primary"
              >
                <span className="shrink-0 font-mono text-meta text-primary">
                  {ticket.key}
                </span>
                <span className="break-words">{ticket.title}</span>
                <ExternalLink className="mt-1 size-3 shrink-0 text-faint" aria-hidden="true" />
              </a>
              {ticket.linkedProject ? (
                <p className="mt-0.5 text-meta text-muted">
                  Projet :{" "}
                  <Link
                    href={`/projets/${ticket.linkedProject.id}`}
                    className="text-primary hover:text-primary-hover"
                  >
                    {ticket.linkedProject.name}
                  </Link>
                </p>
              ) : null}
            </div>
            <span
              className={cn(
                "shrink-0 rounded-full border px-2 py-0.5 text-badge font-semibold",
                STATUS_STYLES[ticket.status],
              )}
            >
              {PLANE_STATUS_LABELS[ticket.status]}
            </span>
          </div>
          {ticket.pullRequest ? (
            <a
              href={ticket.pullRequest.url}
              target="_blank"
              rel="noreferrer"
              className="mt-1.5 inline-flex max-w-full items-center gap-1.5 text-meta text-muted hover:text-primary"
            >
              <GitPullRequest className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">
                PR #{ticket.pullRequest.number}
                {ticket.pullRequest.draft ? " (brouillon)" : ""} · {ticket.pullRequest.title}
              </span>
            </a>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
