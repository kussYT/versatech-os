"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setCompanyWebsiteProjectAction } from "@/actions/websites";
import { controlClassName } from "@/components/ui/field";
import { PROJECT_STATUS_LABELS } from "@/lib/crm/constants";
import type { ProjectStatus } from "@/generated/prisma/client";

export type WebsiteProjectOption = {
  id: string;
  name: string;
  status: ProjectStatus;
};

type WebsiteProjectPickerProps = {
  companyId: string;
  projects: readonly WebsiteProjectOption[];
  selectedProjectId: string | null;
};

const AUTO_VALUE = "";

export function WebsiteProjectPicker({
  companyId,
  projects,
  selectedProjectId,
}: WebsiteProjectPickerProps) {
  const selectId = useId();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [value, setValue] = useState(selectedProjectId ?? AUTO_VALUE);
  const [seen, setSeen] = useState(selectedProjectId);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  if (seen !== selectedProjectId) {
    setSeen(selectedProjectId);
    setValue(selectedProjectId ?? AUTO_VALUE);
  }

  if (projects.length === 0) {
    return null;
  }

  function change(next: string) {
    if (next === value || pending) {
      return;
    }
    const previous = value;
    setValue(next);
    setMessage(null);
    startTransition(async () => {
      const result = await setCompanyWebsiteProjectAction({
        companyId,
        projectId: next === AUTO_VALUE ? null : next,
      });
      if (!result.ok) {
        setValue(previous);
        setMessage({ ok: false, text: result.message ?? "Impossible d'enregistrer le projet site." });
        return;
      }
      setMessage({ ok: true, text: result.message ?? "Projet site enregistré." });
      router.refresh();
    });
  }

  return (
    <div className="space-y-1.5">
      <label htmlFor={selectId} className="text-meta font-medium text-muted">
        Projet du site
      </label>
      <select
        id={selectId}
        className={controlClassName}
        value={value}
        disabled={pending}
        onChange={(event) => change(event.target.value)}
      >
        <option value={AUTO_VALUE}>Automatique (projet principal)</option>
        {projects.map((project) => (
          <option key={project.id} value={project.id}>
            {project.name} · {PROJECT_STATUS_LABELS[project.status]}
          </option>
        ))}
      </select>
      {message ? (
        <p
          className={message.ok ? "text-meta text-faint" : "text-meta text-danger"}
          role={message.ok ? "status" : "alert"}
        >
          {message.text}
        </p>
      ) : null}
    </div>
  );
}
