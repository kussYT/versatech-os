"use client";

import type { ReactNode } from "react";
import { useMemo, useState } from "react";
import {
  CalendarClock,
  Mail,
  MessageSquare,
  NotebookPen,
  Phone,
  Plus,
  RotateCcw,
} from "lucide-react";
import Link from "next/link";
import { ClientJourneySection } from "@/components/crm/client-journey";
import { CommercialBriefSection } from "@/components/crm/commercial-brief-section";
import { CompanyWebsiteSection } from "@/components/crm/company-website-section";
import { TerrainBar } from "@/components/crm/terrain-bar";
import { CreateOpportunityDialog } from "@/components/crm/create-opportunity-dialog";
import { EditCompanyDialog } from "@/components/crm/edit-company-dialog";
import { FollowUpDialog } from "@/components/crm/follow-up-dialog";
import { InteractionDialog } from "@/components/crm/interaction-dialog";
import { QuickInteractionPanel } from "@/components/crm/quick-interaction-panel";
import { CreateProjectDialog } from "@/components/projects/create-project-dialog";
import { DocumentSection } from "@/components/documents/document-section";
import { CreateQuoteDialog } from "@/components/quotes/create-quote-dialog";
import { AbandonQuoteForm } from "@/components/quotes/abandon-quote-form";
import { QuoteStatusActions } from "@/components/quotes/quote-status-actions";
import { QuoteStatusBadge } from "@/components/quotes/quote-status-badge";
import { FinanceSection } from "@/components/finances/finance-section";
import { CompanyMaintenanceSection } from "@/components/maintenance/company-maintenance-section";
import { MotionGroup, PageEnter } from "@/components/motion/animate-in";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { LifecycleBadge } from "@/components/ui/lifecycle-badge";
import { PriorityBadge } from "@/components/ui/priority-badge";
import {
  COMPANY_LIFECYCLE_LABELS,
  OPPORTUNITY_STAGE_LABELS,
  PRIORITY_LABELS,
} from "@/lib/crm/constants";
import { formatDate, formatDateTime, formatMoney } from "@/lib/crm/form-data";
import { CompanyCommercial } from "@/components/crm/company-commercial";
import { CompanyInlineFields } from "@/components/crm/company-inline-fields";
import { companyProfileCompleteness } from "@/lib/crm/company-profile";
import {
  buildFicheMaintenanceLines,
  buildFicheProjectLines,
  formatFicheActionDate,
  resolveFicheNextAction,
} from "@/lib/crm/company-fiche";
import {
  INTERACTION_DIRECTION_LABELS,
  INTERACTION_RESULT_LABELS,
  INTERACTION_TYPE_LABELS,
} from "@/lib/crm/labels";
import type { JourneyBoard } from "@/lib/crm/journey-cursor";
import type { CompanyDetail } from "@/lib/queries/companies";
import type { PaymentFormOptions } from "@/lib/queries/payments";
import type { InteractionType } from "@/generated/prisma/client";
import { projectDraftFromSale } from "@/lib/projects/draft";
import { parseCommercialBrief } from "@/lib/prospection/brief";
import { isTerrainVisit } from "@/lib/prospection/visit";
import { parseMoneyToCents } from "@/lib/money";

type CompanyHubProps = {
  company: CompanyDetail;
  paymentOptions: PaymentFormOptions;
  journeyBoard: JourneyBoard;
};

export function CompanyHub({ company, paymentOptions, journeyBoard }: CompanyHubProps) {
  const [interactionOpen, setInteractionOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickMessage, setQuickMessage] = useState<string | null>(null);
  const [followUpOpen, setFollowUpOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [opportunityOpen, setOpportunityOpen] = useState(false);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [projectOpen, setProjectOpen] = useState(false);
  const [projectDraft, setProjectDraft] = useState<ReturnType<typeof projectDraftFromSale> | null>(null);
  const isClient = company.lifecycleStatus === "CLIENT";
  const brief = parseCommercialBrief(company.commercialBrief);
  const contact = company.contacts.find((item) => item.isPrimary) ?? company.contacts[0] ?? null;
  const contactName = contact ? `${contact.firstName} ${contact.lastName}`.trim() : null;

  const nextAction = useMemo(
    () => resolveFicheNextAction({ nextFollowUp: company.nextFollowUp }),
    [company.nextFollowUp],
  );
  const nextActionDate = formatFicheActionDate(nextAction?.dueAt ?? null);

  const projectLines = useMemo(
    () =>
      buildFicheProjectLines({
        projects: company.projects,
        quotes: company.quotes,
        payments: company.payments,
      }),
    [company.projects, company.quotes, company.payments],
  );
  const maintenanceLines = useMemo(
    () => buildFicheMaintenanceLines(company.maintenanceContracts),
    [company.maintenanceContracts],
  );

  const hasVerifiedCompanyRemaining =
    company.payments.some((payment) => payment.status === "PAID" || payment.status === "PENDING" || payment.status === "OVERDUE") &&
    parseMoneyToCents(company.finance.signedUncollected) > BigInt(0);

  const whereWeAre = [
    COMPANY_LIFECYCLE_LABELS[company.lifecycleStatus],
    company.principalPrestation?.label ?? null,
    company.principalProject
      ? company.projects.find((project) => project.id === company.principalProject?.id)?.name ??
        company.principalProject.name
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <PageEnter className="vos-fiche-column mx-auto space-y-4">
      <MotionGroup index={0}>
        <TerrainBar
          company={company}
          brief={brief}
          onCall={() => {
            if (company.phone) {
              window.location.href = `tel:${company.phone}`;
            }
            setQuickOpen(true);
          }}
          onInteraction={() => setQuickOpen(true)}
          onFollowUp={() => setFollowUpOpen(true)}
          onOpportunity={() => setOpportunityOpen(true)}
        />

        <Card className="mt-4 p-4 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <p className="text-[10px] font-extrabold tracking-[0.18em] text-muted uppercase">
              Fiche client
            </p>
            <h1 className="mt-1 text-[1.65rem] font-semibold tracking-[-0.04em] text-foreground sm:text-[1.85rem]">
              {company.name}
            </h1>
            <p className="mt-1.5 text-body text-muted">
              {[contactName ? `Contact · ${contactName}` : null, whereWeAre || null]
                .filter(Boolean)
                .join(" · ") || "Statut à renseigner"}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <LifecycleBadge status={company.lifecycleStatus} />
              <PriorityBadge
                priority={company.priority.toLowerCase() as "low" | "normal" | "medium" | "high" | "urgent"}
                label={PRIORITY_LABELS[company.priority]}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2 sm:justify-end">
            <Button onClick={() => setQuickOpen(true)}>
              <NotebookPen className="size-4" aria-hidden="true" />
              Ajouter une note
            </Button>
            <Button variant="secondary" onClick={() => setFollowUpOpen(true)}>
              <RotateCcw className="size-4" aria-hidden="true" />
              Relance
            </Button>
            <Button variant="ghost" onClick={() => setEditOpen(true)}>
              Modifier
            </Button>
          </div>
        </div>
      </Card>
      </MotionGroup>

      {quickMessage ? (
        <p className="text-meta text-muted" role="status">
          {quickMessage}
        </p>
      ) : null}

      {quickOpen ? (
        <QuickInteractionPanel
          companyId={company.id}
          onClose={() => setQuickOpen(false)}
          onOpenFullForm={() => {
            setQuickOpen(false);
            setInteractionOpen(true);
          }}
          onSaved={setQuickMessage}
        />
      ) : null}

      <MotionGroup index={1} className="space-y-4">
      <section className="vos-next-action p-4 sm:p-5" aria-label="Prochaine action">
        <p className="text-[10px] font-extrabold tracking-[0.16em] text-white/75 uppercase">
          Prochaine action
        </p>
        {nextAction ? (
          <div className="mt-2">
            <p className="text-[1.05rem] leading-snug font-semibold tracking-[-0.02em] text-white sm:text-[1.15rem]">
              {nextAction.title}
            </p>
            {nextActionDate ? (
              <p className="mt-2 text-meta text-white/80">{nextActionDate}</p>
            ) : null}
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-body text-white/85">Aucune prochaine action planifiée.</p>
            <Button
              variant="secondary"
              size="sm"
              className="border-white/40 bg-white/90 text-[#122b51] hover:bg-white"
              onClick={() => setFollowUpOpen(true)}
            >
              Planifier
            </Button>
          </div>
        )}
      </section>

      <Card className="p-4 sm:p-5">
        <h2 className="text-section text-foreground">Devis et paiements</h2>
        <p className="mt-1 text-meta text-muted">
          Totaux vérifiés · absent ≠ zéro inventé
        </p>
        <dl className="mt-4 grid gap-3 sm:grid-cols-3">
          <div>
            <dt className="text-meta text-muted">Total TTC signé</dt>
            <dd className="mt-1 text-body font-semibold tabular-nums text-foreground">
              {formatMoney(company.finance.signed)}
            </dd>
          </div>
          <div>
            <dt className="text-meta text-muted">Encaissé</dt>
            <dd className="mt-1 text-body font-semibold tabular-nums text-foreground">
              {formatMoney(company.finance.collected)}
            </dd>
          </div>
          <div>
            <dt className="text-meta text-muted">Solde</dt>
            <dd className="mt-1 text-body font-semibold tabular-nums text-foreground">
              {hasVerifiedCompanyRemaining
                ? formatMoney(company.finance.signedUncollected)
                : "—"}
            </dd>
          </div>
        </dl>
      </Card>

      <Card className="p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-section text-foreground">Projet</h2>
            <p className="mt-1 text-meta text-muted">
              Accès projet · solde vérifié seulement
            </p>
          </div>
          {isClient ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setProjectDraft(null);
                setProjectOpen(true);
              }}
            >
              <Plus className="size-4" aria-hidden="true" />
              Projet
            </Button>
          ) : null}
        </div>

        {projectLines.length === 0 && maintenanceLines.length === 0 ? (
          <EmptyState
            title="Aucun projet"
            description="Les projets et devis liés apparaîtront ici."
            action={
              isClient ? (
                <Button
                  size="sm"
                  onClick={() => {
                    setProjectDraft(null);
                    setProjectOpen(true);
                  }}
                >
                  Créer un projet
                </Button>
              ) : null
            }
          />
        ) : (
          <ul className="mt-4 divide-y divide-[#849eba]/35">
            {projectLines.map((line) => (
              <li key={line.projectId} className="py-3 first:pt-0 last:pb-0">
                <Link
                  href={line.href}
                  className="block rounded-xl px-1 py-1 transition-colors hover:bg-white/55"
                >
                  <p className="text-body font-medium text-foreground">
                    {[line.label, line.quoteLabel].filter(Boolean).join(" · ")}
                  </p>
                  {line.remainingLabel ? (
                    <p className="mt-1 text-meta text-primary">{line.remainingLabel}</p>
                  ) : null}
                </Link>
              </li>
            ))}
            {maintenanceLines.map((line) => (
              <li key={line.id} className="py-3 first:pt-0 last:pb-0">
                <p className="text-body font-medium text-foreground">{line.label}</p>
              </li>
            ))}
          </ul>
        )}

        {hasVerifiedCompanyRemaining ? (
          <p className="mt-4 rounded-xl border border-white/70 bg-white/55 px-3 py-2 text-meta text-foreground">
            Reste à encaisser (vérifié) · {formatMoney(company.finance.signedUncollected)}
          </p>
        ) : null}
      </Card>
      </MotionGroup>

      <MotionGroup index={2} className="space-y-4">
      <details className="glass-card rounded-[1.4rem] px-4 py-3.5">
        <summary className="cursor-pointer text-body font-medium text-foreground">
          Documents
        </summary>
        <div className="mt-4 space-y-4">
          <Card className="p-5 shadow-none">
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-section text-foreground">Devis</h3>
              {company.quoteOpportunities.length > 0 ? (
                <Button size="sm" variant="secondary" onClick={() => setQuoteOpen(true)}>
                  Créer un devis
                </Button>
              ) : null}
            </div>
            {company.quotes.length === 0 ? (
              <EmptyState
                title="Aucun devis"
                description="Créez un devis dès qu'une opportunité commerciale est ouverte."
              />
            ) : (
              <ul className="mt-4 space-y-2">
                {company.quotes.map((quote) => (
                  <li
                    key={quote.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/70 bg-white/50 px-4 py-3"
                  >
                    <div>
                      <p className="font-mono text-body text-foreground">{quote.reference}</p>
                      <p className="mt-1 text-meta text-muted">{quote.opportunityTitle}</p>
                      <p className="mt-1 font-sans text-meta tabular-nums text-muted">
                        {formatMoney(quote.amountIncTax)}
                        {quote.sentAt ? ` · Envoyé ${formatDate(quote.sentAt)}` : ""}
                        {quote.acceptedAt ? ` · Accepté ${formatDate(quote.acceptedAt)}` : ""}
                      </p>
                    </div>
                    <div className="flex w-full max-w-md flex-col items-stretch gap-2 sm:items-end">
                      <QuoteStatusBadge status={quote.status} />
                      <QuoteStatusActions
                        quoteId={quote.id}
                        status={quote.status}
                        projectId={quote.projectId}
                        onCreateProject={
                          quote.status === "ACCEPTED" && !quote.projectId
                            ? () => {
                                setProjectDraft(
                                  projectDraftFromSale({
                                    companyId: company.id,
                                    companyName: company.name,
                                    opportunityTitle: quote.opportunityTitle,
                                    quoteAmountIncTax: quote.amountIncTax,
                                    quoteId: quote.id,
                                  }),
                                );
                                setProjectOpen(true);
                              }
                            : undefined
                        }
                      />
                      {quote.status === "ACCEPTED" ? (
                        <AbandonQuoteForm
                          quoteId={quote.id}
                          reference={quote.reference}
                          amountLabel={formatMoney(quote.amountIncTax)}
                        />
                      ) : null}
                      {quote.status === "ABANDONED" && quote.abandonReason ? (
                        <p className="text-meta text-faint">Motif · {quote.abandonReason}</p>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {company.lifecycleStatus === "CLIENT" ||
          company.quotes.some((quote) => quote.status === "ACCEPTED") ||
          company.payments.length > 0 ? (
            <FinanceSection
              totals={company.finance}
              payments={company.payments}
              options={paymentOptions}
              defaultCompanyId={company.id}
              hideCompany
            />
          ) : null}

          <DocumentSection
            documents={company.documents}
            companies={[{ id: company.id, name: company.name }]}
            projects={company.projects.map((project) => ({
              id: project.id,
              name: project.name,
              companyId: company.id,
            }))}
            defaultCompanyId={company.id}
          />
        </div>
      </details>

      <details className="glass-card rounded-[1.4rem] px-4 py-3.5">
        <summary className="cursor-pointer text-body font-medium text-foreground">
          Historique
        </summary>
        <div className="mt-4">
          {company.timeline.length === 0 ? (
            <EmptyState
              title="Aucune interaction"
              description="Enregistrez un appel, un e-mail ou une note."
              action={
                <Button size="sm" onClick={() => setQuickOpen(true)}>
                  + Interaction
                </Button>
              }
            />
          ) : (
            <ol className="space-y-3">
              {company.timeline.map((item) =>
                item.kind === "interaction" ? (
                  <li
                    key={item.interaction.id}
                    className="rounded-xl border border-white/70 bg-white/50 px-4 py-3"
                  >
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 text-muted" aria-hidden="true">
                        <InteractionIcon type={item.interaction.type} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <p className="text-body font-medium text-foreground">
                            {isTerrainVisit(item.interaction)
                              ? "Visite terrain"
                              : interactionLabel(item.interaction.type)}
                          </p>
                          <span className="text-meta text-muted">
                            {INTERACTION_DIRECTION_LABELS[item.interaction.direction]}
                          </span>
                          {item.interaction.subject ? (
                            <span className="text-meta text-muted">· {item.interaction.subject}</span>
                          ) : null}
                          {item.interaction.result && !isTerrainVisit(item.interaction) ? (
                            <span className="text-meta text-muted">
                              · {INTERACTION_RESULT_LABELS[item.interaction.result]}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1 font-mono text-meta text-faint">
                          {formatDateTime(item.at)}
                        </p>
                        {item.interaction.followUpDueAt ? (
                          <p className="mt-1 text-meta text-muted">
                            Relance prévue le {formatDate(item.interaction.followUpDueAt)}
                          </p>
                        ) : null}
                        {item.interaction.notes ? (
                          <p className="mt-2 text-body text-muted">{item.interaction.notes}</p>
                        ) : null}
                      </div>
                    </div>
                  </li>
                ) : item.kind === "quote" ? (
                  <li key={item.id} className="rounded-xl border border-white/70 bg-white/50 px-4 py-3">
                    <p className="text-body font-medium text-foreground">
                      {item.toStatus === "SENT"
                        ? "Devis envoyé"
                        : item.toStatus === "ACCEPTED"
                          ? "Devis accepté"
                          : item.toStatus === "ABANDONED"
                            ? "Devis clôturé sans encaissement"
                            : "Devis refusé"}
                    </p>
                    <p className="mt-1 text-meta text-muted">
                      {item.reference}
                      {item.amount && Number(item.amount) > 0 ? ` · ${formatMoney(item.amount)}` : ""}
                    </p>
                    {item.reason ? (
                      <p className="mt-1 text-meta text-muted">Motif · {item.reason}</p>
                    ) : null}
                    <p className="mt-1 font-mono text-meta text-faint">{formatDateTime(item.at)}</p>
                  </li>
                ) : item.kind === "projectAbandoned" ? (
                  <li key={item.id} className="rounded-xl border border-white/70 bg-white/50 px-4 py-3">
                    <p className="text-body font-medium text-foreground">Projet abandonné</p>
                    {item.reason ? (
                      <p className="mt-1 text-meta text-muted">Motif · {item.reason}</p>
                    ) : null}
                    <p className="mt-1 font-mono text-meta text-faint">{formatDateTime(item.at)}</p>
                  </li>
                ) : item.kind === "followUp" ? (
                  <li key={item.id} className="rounded-xl border border-white/70 bg-white/50 px-4 py-3">
                    <p className="text-body font-medium text-foreground">Relance prévue</p>
                    <p className="mt-1 text-meta text-muted">
                      {item.title} · {formatDate(item.dueAt)}
                    </p>
                  </li>
                ) : (
                  <li
                    key={item.id}
                    className="rounded-xl border border-white/70 bg-white/50 px-4 py-3"
                  >
                    <p className="text-body font-medium text-foreground">
                      {item.kind === "stage"
                        ? item.toStage === "WON"
                          ? "Opportunité gagnée"
                          : item.toStage === "LOST"
                            ? "Opportunité perdue"
                            : "Étape commerciale"
                        : "Statut entreprise"}
                    </p>
                    <p className="mt-1 text-meta text-muted">
                      {item.kind === "stage"
                        ? `${item.title} · ${OPPORTUNITY_STAGE_LABELS[item.fromStage]} → ${OPPORTUNITY_STAGE_LABELS[item.toStage]}`
                        : `${COMPANY_LIFECYCLE_LABELS[item.from]} → ${COMPANY_LIFECYCLE_LABELS[item.to]}`}
                    </p>
                    {item.kind === "stage" && item.value && Number(item.value) > 0 ? (
                      <p className="mt-1 text-meta text-muted">{formatMoney(item.value)}</p>
                    ) : null}
                    <p className="mt-1 font-mono text-meta text-faint">{formatDateTime(item.at)}</p>
                  </li>
                ),
              )}
            </ol>
          )}
        </div>
      </details>

      <details className="glass-card rounded-[1.4rem] px-4 py-3.5">
        <summary className="cursor-pointer text-body font-medium text-foreground">
          Parcours, opportunité et site
        </summary>
        <div className="mt-4 space-y-4">
          <ClientJourneySection
            journey={company.journey}
            companyId={company.id}
            opportunities={company.opportunities.map((opportunity) => ({
              id: opportunity.id,
              title: opportunity.title,
            }))}
            projects={company.projects.map((project) => ({
              id: project.id,
              name: project.name,
              opportunityId: project.opportunityId,
            }))}
            board={journeyBoard}
            journeyViews={company.journeyViews}
            principalPrestation={company.principalPrestation}
          />
          <Card className="p-5 shadow-none">
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-section text-foreground">Opportunités</h3>
              <Button size="sm" variant="secondary" onClick={() => setOpportunityOpen(true)}>
                Créer
              </Button>
            </div>
            <div className="mt-4">
              <CompanyCommercial company={company} onMessage={setQuickMessage} />
            </div>
          </Card>
          <CompanyWebsiteSection
            companyId={company.id}
            model={company.websiteStatus}
            projects={company.websiteProjectOptions}
            selectedProjectId={company.websiteProjectId}
          />
          <CompanyMaintenanceSection
            companyId={company.id}
            companyName={company.name}
            contracts={company.maintenanceContracts}
            projects={company.projects.map((project) => ({
              id: project.id,
              name: project.name,
              companyId: company.id,
            }))}
          />
          <details className="rounded-xl border border-white/70 bg-white/45 px-4 py-3">
            <summary className="cursor-pointer text-body font-medium text-foreground">
              Fiche et brief commercial
            </summary>
            <div className="mt-4 space-y-4">
              <CompanyInfo company={company} />
              <CommercialBriefSection
                companyId={company.id}
                industry={company.industry}
                description={company.description}
                website={company.website}
                brief={brief}
              />
            </div>
          </details>
        </div>
      </details>
      </MotionGroup>

      <InteractionDialog
        open={interactionOpen}
        onClose={() => setInteractionOpen(false)}
        companyId={company.id}
      />
      <FollowUpDialog
        open={followUpOpen}
        onClose={() => setFollowUpOpen(false)}
        companyId={company.id}
      />
      <EditCompanyDialog
        open={editOpen}
        onClose={() => setEditOpen(false)}
        company={company}
      />
      <CreateOpportunityDialog
        open={opportunityOpen}
        onClose={() => setOpportunityOpen(false)}
        companyId={company.id}
      />
      <CreateQuoteDialog
        open={quoteOpen}
        onClose={() => setQuoteOpen(false)}
        companyId={company.id}
        opportunities={company.quoteOpportunities}
      />
      <CreateProjectDialog
        open={projectOpen}
        onClose={() => setProjectOpen(false)}
        companyId={company.id}
        quotes={company.acceptedQuotes}
        defaults={projectDraft}
      />
    </PageEnter>
  );
}

function CompanyInfo({ company }: { company: CompanyDetail }) {
  const contact = company.contacts[0];

  return (
    <Card className="p-5 shadow-none">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-section text-foreground">Informations</h2>
        <p className="text-meta text-faint">Profil {companyProfileCompleteness(company)} %</p>
      </div>
      <dl className="mt-4 grid gap-3 sm:grid-cols-2">
        <CompanyInlineFields
          companyId={company.id}
          values={{
            email: company.email,
            phone: company.phone,
            website: company.website,
            address: company.address,
            city: company.city,
            postalCode: company.postalCode,
            instagram: company.instagram,
            linkedin: company.linkedin,
            industry: company.industry,
            source: company.source,
          }}
        />
        <InfoItem label="Contact">
          {contact
            ? `${contact.firstName} ${contact.lastName}${contact.role ? ` · ${contact.role}` : ""}`
            : "—"}
        </InfoItem>
        <InfoItem label="Contact e-mail">
          {contact?.email ? (
            <a href={`mailto:${contact.email}`} className="text-primary hover:text-primary-hover">
              {contact.email}
            </a>
          ) : (
            "—"
          )}
        </InfoItem>
        <InfoItem label="Contact téléphone">
          {contact?.phone ? (
            <a href={`tel:${contact.phone}`} className="text-primary hover:text-primary-hover">
              {contact.phone}
            </a>
          ) : (
            "—"
          )}
        </InfoItem>
      </dl>
      {company.description ? (
        <div className="mt-4 border-t border-border pt-4">
          <p className="text-meta text-faint">Notes</p>
          <p className="mt-1 whitespace-pre-wrap text-body text-muted">{company.description}</p>
        </div>
      ) : null}
    </Card>
  );
}

function InfoItem({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-meta text-faint">{label}</dt>
      <dd className="mt-0.5 text-body text-foreground">{children}</dd>
    </div>
  );
}

function interactionLabel(type: InteractionType) {
  if (type in INTERACTION_TYPE_LABELS) {
    return INTERACTION_TYPE_LABELS[type as keyof typeof INTERACTION_TYPE_LABELS];
  }
  return type;
}

function InteractionIcon({ type }: { type: InteractionType }) {
  if (type === "CALL") {
    return <Phone className="size-4" />;
  }
  if (type === "EMAIL") {
    return <Mail className="size-4" />;
  }
  if (type === "MEETING") {
    return <CalendarClock className="size-4" />;
  }
  if (type === "MESSAGE") {
    return <MessageSquare className="size-4" />;
  }
  return <NotebookPen className="size-4" />;
}
