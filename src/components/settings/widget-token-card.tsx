"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, useTransition } from "react";
import {
  issueCockpitWidgetToken,
  revokeApiAccessToken,
} from "@/actions/api-tokens";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, controlClassName } from "@/components/ui/field";
import { formatDate } from "@/lib/dates";
import type { ActiveApiToken, ProjectChoice } from "@/lib/vos-api/tokens";
import {
  API_TOKEN_MAX_DAYS,
  API_TOKEN_MAX_PROJECTS,
  API_TOKEN_MAX_TEXT,
  COCKPIT_WIDGET_INTEGRATION_NAME,
  WIDGET_TOKEN_DEFAULT_DAYS,
} from "@/lib/vos-api/widget-token";

type WidgetTokenCardProps = {
  projects: ProjectChoice[];
  tokens: ActiveApiToken[];
};

type Issued = {
  token: string;
  expiresAt: string;
  projectCount: number;
  revokedPreviousCount: number;
  rotationIncomplete: boolean;
};

const subscribeNever = () => () => {};
const readOrigin = () => window.location.origin;
const readServerOrigin = () => "";

export function WidgetTokenCard({ projects, tokens }: WidgetTokenCardProps) {
  const router = useRouter();
  const origin = useSyncExternalStore(subscribeNever, readOrigin, readServerOrigin);
  const allFits = projects.length > 0 && projects.length <= API_TOKEN_MAX_PROJECTS;

  const [scope, setScope] = useState<"all" | "selection">(allFits ? "all" : "selection");
  const [selected, setSelected] = useState<Set<string>>(
    () =>
      new Set(
        projects
          .filter((project) => !project.closed)
          .slice(0, API_TOKEN_MAX_PROJECTS)
          .map((project) => project.id),
      ),
  );
  const [days, setDays] = useState(String(WIDGET_TOKEN_DEFAULT_DAYS));
  const [label, setLabel] = useState("");
  const [revokePrevious, setRevokePrevious] = useState(false);
  const [issued, setIssued] = useState<Issued | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState<"token" | "url" | null>(null);
  const [pending, startTransition] = useTransition();
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const widgetTokens = tokens.filter(
    (token) => token.integrationName === COCKPIT_WIDGET_INTEGRATION_NAME,
  );
  const otherTokens = tokens.filter(
    (token) => token.integrationName !== COCKPIT_WIDGET_INTEGRATION_NAME,
  );

  function toggleProject(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else if (next.size < API_TOKEN_MAX_PROJECTS) {
        next.add(id);
      }
      return next;
    });
  }

  function issue() {
    setMessage(null);
    setCopied(null);
    const parsedDays = Number(days);
    startTransition(async () => {
      const result = await issueCockpitWidgetToken({
        days: parsedDays,
        scope,
        projectIds: scope === "selection" ? [...selected] : [],
        label: label.trim() || undefined,
        revokePrevious,
      });
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setIssued({
        token: result.token,
        expiresAt: result.expiresAt,
        projectCount: result.projectCount,
        revokedPreviousCount: result.revokedPreviousCount,
        rotationIncomplete: result.rotationIncomplete,
      });
      router.refresh();
    });
  }

  function revoke(tokenId: string) {
    setMessage(null);
    setRevokingId(tokenId);
    startTransition(async () => {
      const result = await revokeApiAccessToken(tokenId);
      setRevokingId(null);
      setMessage(result.ok ? "Jeton révoqué. Il est refusé immédiatement." : result.message);
      if (result.ok) {
        router.refresh();
      }
    });
  }

  async function copy(kind: "token" | "url", value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(kind);
    } catch {
      setCopied(null);
      setMessage("Copie impossible : sélectionnez le texte et copiez-le à la main.");
    }
  }

  return (
    <div className="space-y-6">
      {issued ? (
        <Card className="space-y-4 px-5 py-5" aria-live="polite">
          <div className="space-y-1.5">
            <h2 className="text-section text-foreground">Jeton émis : copiez-le maintenant</h2>
            <p className="text-body text-muted">
              Il n&apos;est affiché <strong>qu&apos;une seule fois</strong>. Le serveur n&apos;en garde
              que l&apos;empreinte : il sera impossible de le relire. Valable jusqu&apos;au{" "}
              {formatDate(issued.expiresAt)}, {issued.projectCount} projet
              {issued.projectCount > 1 ? "s" : ""}, lecture du cockpit seulement.
              {issued.revokedPreviousCount > 0
                ? ` ${issued.revokedPreviousCount} ancien${issued.revokedPreviousCount > 1 ? "s" : ""} jeton${issued.revokedPreviousCount > 1 ? "s" : ""} du widget révoqué${issued.revokedPreviousCount > 1 ? "s" : ""}.`
                : ""}
            </p>
          </div>

          {issued.rotationIncomplete ? (
            <p
              role="alert"
              className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-meta text-danger"
            >
              La rotation est incomplète : un ancien jeton du widget peut être encore valide.
              Vérifiez la liste « Jetons actifs » et révoquez-le à la main.
            </p>
          ) : null}

          <Field label="Adresse à coller dans le widget" htmlFor="widget-url">
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="widget-url"
                readOnly
                value={origin}
                className={`${controlClassName} font-mono`}
                onFocus={(event) => event.currentTarget.select()}
              />
              <Button type="button" variant="secondary" onClick={() => copy("url", origin)}>
                {copied === "url" ? "Copiée" : "Copier l'adresse"}
              </Button>
            </div>
          </Field>

          <Field label="Jeton (à coller dans le widget)" htmlFor="widget-token">
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="widget-token"
                readOnly
                value={issued.token}
                autoComplete="off"
                spellCheck={false}
                className={`${controlClassName} font-mono`}
                onFocus={(event) => event.currentTarget.select()}
              />
              <Button type="button" onClick={() => copy("token", issued.token)}>
                {copied === "token" ? "Copié" : "Copier le jeton"}
              </Button>
            </div>
          </Field>

          <p className="text-meta text-muted">
            Collez-le directement dans la fenêtre Configuration du widget (il part dans le
            Gestionnaire d&apos;informations d&apos;identification de Windows). Ne l&apos;envoyez ni par
            mail ni par messagerie. Notez la date d&apos;expiration : le widget la demande et vous
            prévient 14 jours avant.
          </p>

          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setIssued(null);
              setCopied(null);
            }}
          >
            J&apos;ai copié le jeton, le masquer
          </Button>
        </Card>
      ) : null}

      <Card className="space-y-5 px-5 py-5">
        <div className="space-y-1.5">
          <h2 className="text-section text-foreground">Émettre un jeton pour le widget</h2>
          <p className="text-body text-muted">
            Jeton en lecture seule (<code className="font-mono text-meta">cockpit.read</code>) :
            il ne peut ni créer de tâche, ni écrire une note, ni lire autre chose que le cockpit.
          </p>
        </div>

        {message ? (
          <p
            role="status"
            className="rounded-xl border border-border bg-white/50 px-3 py-2 text-meta text-foreground"
          >
            {message}
          </p>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Durée (jours)"
            htmlFor="widget-days"
            hint={`${WIDGET_TOKEN_DEFAULT_DAYS} jours par défaut, ${API_TOKEN_MAX_DAYS} au plus.`}
          >
            <input
              id="widget-days"
              type="number"
              inputMode="numeric"
              min={1}
              max={API_TOKEN_MAX_DAYS}
              step={1}
              value={days}
              onChange={(event) => setDays(event.target.value)}
              className={controlClassName}
            />
          </Field>
          <Field
            label="Libellé (facultatif)"
            htmlFor="widget-label"
            hint="Pour reconnaître le poste, par exemple « PC bureau »."
          >
            <input
              id="widget-label"
              type="text"
              maxLength={API_TOKEN_MAX_TEXT}
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              className={controlClassName}
            />
          </Field>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-meta font-medium text-muted">Projets visibles dans le widget</legend>
          <label className="flex min-h-11 items-start gap-2 text-body">
            <input
              type="radio"
              name="widget-scope"
              checked={scope === "all"}
              disabled={!allFits}
              onChange={() => setScope("all")}
              className="mt-1 size-4"
            />
            <span>
              Tous les projets ({projects.length})
              <span className="mt-0.5 block text-meta text-muted">
                {allFits
                  ? "Liste figée à l'émission : un projet créé plus tard n'y figure pas. Réémettez un jeton pour l'ajouter."
                  : projects.length === 0
                    ? "Aucun projet à ce jour."
                    : `Indisponible : plus de ${API_TOKEN_MAX_PROJECTS} projets (plafond de sécurité).`}
              </span>
            </span>
          </label>
          <label className="flex min-h-11 items-start gap-2 text-body">
            <input
              type="radio"
              name="widget-scope"
              checked={scope === "selection"}
              onChange={() => setScope("selection")}
              className="mt-1 size-4"
            />
            <span>
              Une sélection ({selected.size}/{API_TOKEN_MAX_PROJECTS})
            </span>
          </label>

          {scope === "selection" ? (
            <ul className="max-h-64 space-y-1 overflow-y-auto rounded-xl border border-border bg-white/40 p-2">
              {projects.map((project) => (
                <li key={project.id}>
                  <label className="flex min-h-9 items-center gap-2 px-1 text-body">
                    <input
                      type="checkbox"
                      checked={selected.has(project.id)}
                      onChange={() => toggleProject(project.id)}
                      className="size-4 rounded border-border"
                    />
                    <span className="min-w-0 truncate">
                      {project.name}
                      <span className="text-meta text-muted"> · {project.companyName}</span>
                      {project.closed ? (
                        <span className="text-meta text-faint"> · terminé</span>
                      ) : null}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          ) : null}
        </fieldset>

        <label className="flex min-h-11 items-start gap-2 text-body">
          <input
            type="checkbox"
            checked={revokePrevious}
            onChange={(event) => setRevokePrevious(event.target.checked)}
            className="mt-1 size-4 rounded border-border"
          />
          <span>
            Révoquer les jetons actifs du widget après l&apos;émission (rotation)
            <span className="mt-0.5 block text-meta text-muted">
              À cocher si vous remplacez un jeton. Un autre poste qui utilise l&apos;ancien jeton
              affichera « Reconnexion nécessaire ».
            </span>
          </span>
        </label>

        <Button
          type="button"
          disabled={pending || (scope === "selection" && selected.size === 0) || projects.length === 0}
          onClick={issue}
        >
          {pending && revokingId === null ? "Émission…" : "Émettre le jeton"}
        </Button>
      </Card>

      <Card className="space-y-4 px-5 py-5">
        <div className="space-y-1.5">
          <h2 className="text-section text-foreground">Jetons actifs</h2>
          <p className="text-body text-muted">
            Ni révoqués ni expirés. Le secret n&apos;est jamais affiché ici. Une révocation est
            immédiate : le widget concerné passe en « Reconnexion nécessaire ».
          </p>
        </div>

        <TokenList
          title="Widget bureau"
          tokens={widgetTokens}
          revokingId={revokingId}
          disabled={pending}
          onRevoke={revoke}
        />
        {otherTokens.length > 0 ? (
          <TokenList
            title="Autres intégrations"
            tokens={otherTokens}
            revokingId={revokingId}
            disabled={pending}
            onRevoke={revoke}
          />
        ) : null}
      </Card>
    </div>
  );
}

function TokenList({
  title,
  tokens,
  revokingId,
  disabled,
  onRevoke,
}: {
  title: string;
  tokens: ActiveApiToken[];
  revokingId: string | null;
  disabled: boolean;
  onRevoke: (tokenId: string) => void;
}) {
  return (
    <div className="space-y-2">
      <h3 className="text-meta font-medium text-muted">{title}</h3>
      {tokens.length === 0 ? (
        <p className="text-body text-muted">Aucun jeton actif.</p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-white/40">
          {tokens.map((token) => (
            <li
              key={token.tokenId}
              className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 space-y-0.5">
                <p className="truncate text-body font-medium text-foreground">
                  {token.label}
                  {title !== "Widget bureau" ? (
                    <span className="text-meta text-muted"> · {token.integrationName}</span>
                  ) : null}
                </p>
                <p className="text-meta text-muted">
                  Émis le {formatDate(token.createdAt)} · expire le {formatDate(token.expiresAt)} ·{" "}
                  {token.projectCount} projet{token.projectCount > 1 ? "s" : ""} ·{" "}
                  {token.operations.join(", ")}
                </p>
              </div>
              <Button
                type="button"
                variant="danger"
                disabled={disabled}
                onClick={() => {
                  if (
                    window.confirm(
                      "Révoquer ce jeton ? Le widget qui l'utilise cessera de fonctionner.",
                    )
                  ) {
                    onRevoke(token.tokenId);
                  }
                }}
              >
                {revokingId === token.tokenId ? "Révocation…" : "Révoquer"}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
