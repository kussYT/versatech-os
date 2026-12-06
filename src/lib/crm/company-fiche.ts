import {
  MAINTENANCE_STATUS_LABELS,
  PROJECT_STATUS_LABELS,
  QUOTE_STATUS_LABELS,
} from "@/lib/crm/constants";
import { formatDate, formatMoney } from "@/lib/crm/form-data";
import { centsToMoneyString, parseMoneyToCents } from "@/lib/money";
import type { MaintenanceStatus, ProjectStatus, QuoteStatus } from "@/generated/prisma/client";

export type FicheNextAction = {
  title: string;
  dueAt: string | null;
};

export type FicheProjectInput = {
  id: string;
  name: string;
  status: ProjectStatus;
};

export type FicheQuoteInput = {
  id: string;
  reference: string;
  status: QuoteStatus;
  amountIncTax: string;
  projectId: string | null;
  opportunityTitle: string;
};

export type FichePaymentInput = {
  id: string;
  status: string;
  amount: string;
  quoteId?: string | null;
  projectId?: string | null;
  quote?: { id: string } | null;
  project?: { id: string } | null;
};

function paymentQuoteId(payment: FichePaymentInput) {
  return payment.quoteId ?? payment.quote?.id ?? null;
}

function paymentProjectId(payment: FichePaymentInput) {
  return payment.projectId ?? payment.project?.id ?? null;
}

export type FicheProjectLine = {
  projectId: string;
  label: string;
  href: string;
  quoteLabel: string | null;
  remainingLabel: string | null;
};

export type FicheMaintenanceLine = {
  id: string;
  label: string;
};

/**
 * Prochaine action visible sur la fiche : relance CRM réelle uniquement.
 * Ne fabrique jamais de texte (ex. Maro) hors données persistées.
 */
export function resolveFicheNextAction(input: {
  nextFollowUp: { title: string; dueAt: string } | null;
}): FicheNextAction | null {
  if (!input.nextFollowUp?.title.trim()) {
    return null;
  }
  return {
    title: input.nextFollowUp.title.trim(),
    dueAt: input.nextFollowUp.dueAt || null,
  };
}

function quotePhrase(quote: FicheQuoteInput) {
  if (quote.status === "ACCEPTED") {
    return `Devis signé : ${formatMoney(quote.amountIncTax)} TTC`;
  }
  return `Devis ${QUOTE_STATUS_LABELS[quote.status].toLowerCase()} : ${formatMoney(quote.amountIncTax)} TTC`;
}

/**
 * Solde « vérifié » : on n'affiche un reste que s'il existe un devis accepté
 * et au moins un paiement enregistré sur ce devis/projet (ledger réel).
 */
export function verifiedRemainingForQuote(input: {
  quote: FicheQuoteInput;
  payments: readonly FichePaymentInput[];
}): string | null {
  if (input.quote.status !== "ACCEPTED") {
    return null;
  }

  const related = input.payments.filter(
    (payment) =>
      paymentQuoteId(payment) === input.quote.id ||
      (input.quote.projectId != null && paymentProjectId(payment) === input.quote.projectId),
  );
  if (related.length === 0) {
    return null;
  }

  const paidCents = related
    .filter((payment) => payment.status === "PAID")
    .reduce((sum, payment) => sum + parseMoneyToCents(payment.amount), BigInt(0));
  const signedCents = parseMoneyToCents(input.quote.amountIncTax);
  const remaining = signedCents > paidCents ? signedCents - paidCents : BigInt(0);
  if (remaining <= BigInt(0)) {
    return null;
  }
  return `Reste vérifié : ${formatMoney(centsToMoneyString(remaining))}`;
}

export function buildFicheProjectLines(input: {
  projects: readonly FicheProjectInput[];
  quotes: readonly FicheQuoteInput[];
  payments: readonly FichePaymentInput[];
}): FicheProjectLine[] {
  return input.projects.map((project) => {
    const quoteForLine =
      input.quotes.find((quote) => quote.projectId === project.id) ?? null;

    return {
      projectId: project.id,
      label: `${project.name} · ${PROJECT_STATUS_LABELS[project.status]}`,
      href: `/projets/${project.id}`,
      quoteLabel: quoteForLine ? quotePhrase(quoteForLine) : null,
      remainingLabel: quoteForLine
        ? verifiedRemainingForQuote({ quote: quoteForLine, payments: input.payments })
        : null,
    };
  });
}

export function buildFicheMaintenanceLines(
  contracts: readonly { id: string; status: MaintenanceStatus; monthlyAmount: string }[],
): FicheMaintenanceLine[] {
  return contracts.map((contract) => ({
    id: contract.id,
    label: `Maintenance · ${MAINTENANCE_STATUS_LABELS[contract.status]} · ${formatMoney(contract.monthlyAmount)} / mois`,
  }));
}

export function formatFicheActionDate(dueAt: string | null) {
  if (!dueAt) {
    return null;
  }
  return formatDate(dueAt);
}
