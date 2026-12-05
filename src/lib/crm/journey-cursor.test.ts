import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyDeclaredJourneyProgress,
  assessDeclaredStepChange,
  DECLARED_JOURNEY_STEPS,
  type JourneyProgressStep,
} from "@/lib/crm/journey-cursor";

function factsSteps(): JourneyProgressStep[] {
  return DECLARED_JOURNEY_STEPS.map((key, index) => ({
    key,
    status: index === 0 ? "COMPLETED" : index === 1 ? "CURRENT" : "UPCOMING",
  }));
}

describe("assessDeclaredStepChange", () => {
  it("autorise un retour sans incohérence quand aucun fait n'est plus avancé", () => {
    const result = assessDeclaredStepChange({
      target: "CONTACT",
      currentDeclared: "DEVIS",
      factsFurthestCompleted: null,
    });
    assert.equal(result.inconsistent, false);
    assert.equal(result.unchanged, false);
  });

  it("détecte une incohérence quand on revient avant des faits attestés", () => {
    const result = assessDeclaredStepChange({
      target: "CONTACT",
      currentDeclared: "DEVELOPPEMENT",
      factsFurthestCompleted: "SIGNATURE",
    });
    assert.equal(result.inconsistent, true);
    assert.deepEqual(result.completedFactsAfter, ["RDV", "DEVIS", "SIGNATURE"]);
  });

  it("ne signale pas d'incohérence pour un avancement ou un même niveau", () => {
    assert.equal(
      assessDeclaredStepChange({
        target: "ACOMPTE",
        currentDeclared: "SIGNATURE",
        factsFurthestCompleted: "SIGNATURE",
      }).inconsistent,
      false,
    );
    assert.equal(
      assessDeclaredStepChange({
        target: "SIGNATURE",
        currentDeclared: "SIGNATURE",
        factsFurthestCompleted: "SIGNATURE",
      }).unchanged,
      true,
    );
  });
});

describe("applyDeclaredJourneyProgress", () => {
  it("laisse les faits inchangés sans curseur déclaré", () => {
    const steps = factsSteps();
    assert.deepEqual(applyDeclaredJourneyProgress(steps, null), steps);
    assert.deepEqual(applyDeclaredJourneyProgress(steps, undefined), steps);
  });

  it("rend les jalons 1…N COMPLETED (verts) quand le curseur est en N", () => {
    const progressed = applyDeclaredJourneyProgress(factsSteps(), "ACOMPTE");
    assert.deepEqual(
      progressed.map((step) => step.status),
      [
        "COMPLETED",
        "COMPLETED",
        "COMPLETED",
        "COMPLETED",
        "COMPLETED",
        "UPCOMING",
        "UPCOMING",
        "UPCOMING",
        "UPCOMING",
      ],
    );
    assert.equal(progressed[4]?.key, "ACOMPTE");
  });

  it("marque toute la frise COMPLETED si le curseur est sur la dernière étape", () => {
    const progressed = applyDeclaredJourneyProgress(factsSteps(), "MAINTENANCE");
    assert.ok(progressed.every((step) => step.status === "COMPLETED"));
  });
});
