"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { controlClassName } from "@/components/ui/field";
import { formatDate } from "@/lib/crm/form-data";
import type { ClientListItem } from "@/lib/queries/clients";
import { cn } from "@/lib/cn";

type ClientExplorerProps = {
  clients: ClientListItem[];
};

function contactLabel(client: ClientListItem) {
  if (!client.primaryContact) {
    return "Contact à renseigner";
  }
  return `${client.primaryContact.firstName} ${client.primaryContact.lastName}`;
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
}

export function ClientExplorer({ clients }: ClientExplorerProps) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) {
      return clients;
    }

    return clients.filter((client) => {
      const haystack = [
        client.name,
        client.industry,
        client.city,
        client.activeProject?.name,
        contactLabel(client),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [clients, query]);

  if (clients.length === 0) {
    return (
      <Card className="px-5">
        <EmptyState
          title="Aucun client"
          description="Les entreprises passent ici après l'acceptation d'un devis."
        />
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <label className="relative flex max-w-md items-center gap-2 rounded-[13px] border border-[#b9cbe7] bg-[#fbfcff] px-3 py-2.5">
        <Search className="size-4 shrink-0 text-muted" aria-hidden="true" />
        <span className="sr-only">Rechercher un client</span>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Rechercher par client ou projet"
          aria-label="Rechercher un client"
          className={cn(controlClassName, "border-0 bg-transparent p-0 shadow-none focus-visible:ring-0")}
        />
      </label>

      {filtered.length === 0 ? (
        <p className="text-meta text-muted">Aucun client ne correspond.</p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((client) => (
            <Link
              key={client.id}
              href={`/entreprises/${client.id}`}
              className="glass-card vos-list-card-hover flex flex-col gap-3 p-4"
            >
              <div className="flex items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-[13px] bg-[#e4edff] text-meta font-semibold text-[#234da9]">
                  {initials(client.name)}
                </span>
                <div className="min-w-0">
                  <h3 className="truncate text-body font-semibold text-foreground">{client.name}</h3>
                  <p className="truncate text-meta text-muted">{contactLabel(client)}</p>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 text-meta">
                <span className="truncate text-muted">
                  {client.activeProject?.name ?? "Aucun projet actif"}
                </span>
                <span className="shrink-0 rounded-full bg-[#e4ecff] px-2 py-0.5 font-medium text-[#244a9f]">
                  Client
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-border/50 pt-3 text-meta">
                <span className="text-muted">Prochaine action</span>
                <strong className="font-semibold text-foreground">
                  {client.nextDeadline ? formatDate(client.nextDeadline) : "—"}
                </strong>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
