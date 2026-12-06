import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildFicheMaintenanceLines,
  buildFicheProjectLines,
  resolveFicheNextAction,
  verifiedRemainingForQuote,
} from "@/lib/crm/company-fiche";

describe("company-fiche", () => {
  it("surfacera uniquement une relance CRM réelle comme prochaine action", () => {
    assert.equal(resolveFicheNextAction({ nextFollowUp: null }), null);
    assert.deepEqual(
      resolveFicheNextAction({
        nextFollowUp: {
          title: "  Revoir les photos avec Romane avant la validation finale.  ",
          dueAt: "2026-12-08T10:00:00.000Z",
        },
      }),
      {
        title: "Revoir les photos avec Romane avant la validation finale.",
        dueAt: "2026-12-08T10:00:00.000Z",
      },
    );
  });

  it("n'affiche pas de solde sans ledger de paiements", () => {
    const quote = {
      id: "q1",
      reference: "DEV-1",
      status: "ACCEPTED" as const,
      amountIncTax: "600.00",
      projectId: "p1",
      opportunityTitle: "Site vitrine",
    };
    assert.equal(verifiedRemainingForQuote({ quote, payments: [] }), null);
  });

  it("calcule un reste vérifié après acompte PAID", () => {
    const quote = {
      id: "q1",
      reference: "DEV-1",
      status: "ACCEPTED" as const,
      amountIncTax: "600.00",
      projectId: "p1",
      opportunityTitle: "Site vitrine",
    };
    assert.equal(
      verifiedRemainingForQuote({
        quote,
        payments: [
          {
            id: "pay1",
            status: "PAID",
            quoteId: "q1",
            projectId: "p1",
            amount: "200.00",
          },
        ],
      }),
      `Reste vérifié : ${new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(400)}`,
    );
  });

  it("construit une ligne projet · statut · devis signé", () => {
    const lines = buildFicheProjectLines({
      projects: [{ id: "p1", name: "Site vitrine", status: "REVIEW" }],
      quotes: [
        {
          id: "q1",
          reference: "DEV-1",
          status: "ACCEPTED",
          amountIncTax: "600.00",
          projectId: "p1",
          opportunityTitle: "Site vitrine",
        },
      ],
      payments: [],
    });
    assert.equal(lines.length, 1);
    assert.equal(lines[0]?.label, "Site vitrine · Recette");
    assert.equal(
      lines[0]?.quoteLabel,
      `Devis signé : ${new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(600)} TTC`,
    );
    assert.equal(lines[0]?.remainingLabel, null);
  });

  it("sépare la maintenance avec son statut", () => {
    const lines = buildFicheMaintenanceLines([
      { id: "m1", status: "ACTIVE", monthlyAmount: "49.00" },
    ]);
    assert.equal(
      lines[0]?.label,
      `Maintenance · Actif · ${new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(49)} / mois`,
    );
  });
});
