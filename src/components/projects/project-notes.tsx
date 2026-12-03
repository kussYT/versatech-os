"use client";

import { useActionState, useState } from "react";
import { addProjectNote } from "@/actions/project-notes";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, controlClassName } from "@/components/ui/field";
import { idleActionResult, type ActionResult } from "@/lib/crm/action-result";
import { formatDateTime } from "@/lib/dates";
import type { ProjectDetail } from "@/lib/queries/projects";

export function ProjectNotes({ projectId, notes }: { projectId: string; notes: ProjectDetail["notes"] }) {
  const [body, setBody] = useState("");
  const [state, formAction, pending] = useActionState(
    async (previous: ActionResult, formData: FormData) => {
      const result = await addProjectNote(previous, formData);
      if (result.ok) {
        setBody("");
      }
      return result;
    },
    idleActionResult,
  );

  return (
    <Card className="space-y-4 p-5">
      <h2 className="text-section text-foreground">Notes du projet</h2>
      {notes.length > 0 && (
        <ul className="space-y-3">
          {notes.map((note) => (
            <li key={note.id}>
              <p className="whitespace-pre-wrap break-words text-body text-foreground">{note.body}</p>
              <p className="text-meta text-muted">{note.author?.name ?? note.integrationName ?? "Intégration"} · {formatDateTime(note.createdAt)}</p>
            </li>
          ))}
        </ul>
      )}
      <form action={formAction} className="space-y-3">
        <input type="hidden" name="projectId" value={projectId} />
        <Field label="Nouvelle note" htmlFor="project-note-body" error={state.fieldErrors?.body?.[0]}>
          <textarea
            id="project-note-body"
            name="body"
            className={controlClassName}
            maxLength={4000}
            rows={3}
            required
            disabled={pending}
            value={body}
            onChange={(event) => setBody(event.target.value)}
          />
        </Field>
        {!state.ok && !state.fieldErrors?.body && state.message && <p role="alert" className="text-meta text-danger">{state.message}</p>}
        <Button type="submit" size="sm" disabled={pending}>Ajouter la note</Button>
      </form>
    </Card>
  );
}
