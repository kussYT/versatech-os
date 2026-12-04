import type { FormEvent } from "react";

export const SENSITIVE_ACTION_CONFIRMS = {
  quoteAccepted:
    "Accepter ce devis ? L'opportunité sera gagnée et l'entreprise deviendra cliente. Le projet ne sera pas créé automatiquement.",
  quoteRejected:
    "Refuser ce devis ? Cette décision clôt le devis dans le workflow actuel.",
  paymentPaid:
    "Marquer ce paiement comme encaissé ? Le montant sera compté dans le CA encaissé.",
  paymentCanceled:
    "Annuler ce paiement ? Il ne sera plus compté dans les encaissements ni le restant dû.",
  maintenanceActivate:
    "Activer ce contrat de maintenance ? Il pourra entrer dans le MRR.",
  maintenancePause:
    "Suspendre ce contrat de maintenance ? Il sortira du MRR tant qu'il restera suspendu.",
  maintenanceEnd:
    "Terminer ce contrat de maintenance ? Il sortira définitivement du MRR.",
  projectCompleted:
    "Marquer ce projet comme terminé ? Cela clôt le développement et compte comme mise en ligne.",
  projectArchived: "Archiver ce projet ? Il sortira des projets actifs.",
  quoteAbandoned:
    "Clôturer ce devis accepté sans encaissement ? Il sortira du prévisionnel actif. Les paiements déjà encaissés restent. Les échéances ouvertes seront annulées.",
  journeyStepBackward:
    "Revenir à une étape antérieure alors que des faits plus avancés existent ? L'étape déclarée sera mise à jour ; devis, paiements et projets restent inchangés.",
  unlinkGithub: (repo: string) =>
    `Retirer l'association GitHub « ${repo} » de ce projet ? Le dépôt ne sera plus lié dans VersaTech OS.`,
  unlinkPlane: (label: string) =>
    `Retirer le lien Plane « ${label} » de ce projet ? Les tickets ne seront plus affichés sur la fiche ni reliés au projet.`,
  removeTourCompany: (companyName: string) =>
    `Retirer « ${companyName} » de la tournée du jour ?`,
} as const;

export function confirmSensitiveAction(
  message: string,
  confirmFn: (prompt: string) => boolean = (prompt) => window.confirm(prompt),
) {
  return confirmFn(message);
}

export function preventUnconfirmedSubmit(
  message: string,
  confirmFn?: (prompt: string) => boolean,
) {
  return (event: Pick<FormEvent<HTMLFormElement>, "preventDefault">) => {
    if (!confirmSensitiveAction(message, confirmFn ?? ((prompt) => window.confirm(prompt)))) {
      event.preventDefault();
    }
  };
}
