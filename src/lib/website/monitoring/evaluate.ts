/**
 * Règles pures du monitoring de sites (VTOS-14) : disponibilité, SSL, incidents, alertes.
 * Aucune I/O. Jours civils en Europe/Paris (`src/lib/dates.ts`).
 */

import { parisParts } from "@/lib/dates";

export type MonitorAvailability = "UP" | "DOWN" | "UNKNOWN";
export type MonitorIncidentKind = "DOWN" | "SSL";

/** Alerte SSL : certificat invalide, expiré ou expirant dans moins de 14 jours civils. */
export const SSL_ALERT_DAYS = 14;

export type ProbeResult = {
  httpStatus: number | null;
  availability: MonitorAvailability;
  sslValid: boolean | null;
  sslExpiresAt: Date | null;
  responseTimeMs: number | null;
  errorCode: string | null;
};

/**
 * Un serveur qui répond (y compris 3xx/4xx comme 401/403) est « UP » ; 5xx et autres codes
 * hors 1xx-4xx comptent comme indisponibles.
 */
export function classifyAvailability(httpStatus: number): MonitorAvailability {
  if (httpStatus >= 100 && httpStatus < 500) {
    return "UP";
  }
  return "DOWN";
}

function civilIndex(value: Date) {
  const parts = parisParts(value);
  return Math.floor(Date.UTC(parts.year, parts.month - 1, parts.day) / 86_400_000);
}

/** Jours civils Paris entre `now` et `target` (négatif si passé). */
export function civilDaysUntilParis(target: Date, now: Date) {
  return civilIndex(target) - civilIndex(now);
}

export type SslState = "valid" | "expiring" | "expired" | "invalid" | "unknown";

export function sslState(
  input: { sslValid: boolean | null; sslExpiresAt: Date | null },
  now: Date,
): SslState {
  const days = input.sslExpiresAt ? civilDaysUntilParis(input.sslExpiresAt, now) : null;
  if (days !== null && days < 0) {
    return "expired";
  }
  if (input.sslValid === false) {
    return "invalid";
  }
  if (days !== null && days < SSL_ALERT_DAYS) {
    return "expiring";
  }
  if (input.sslValid === true) {
    return "valid";
  }
  return "unknown";
}

export type CheckSnapshot = {
  availability: MonitorAvailability;
  httpStatus: number | null;
  sslValid: boolean | null;
  sslExpiresAt: Date | null;
  errorCode: string | null;
};

export type OpenIncident = { id: string; kind: MonitorIncidentKind };

export type IncidentAction =
  | { type: "open"; kind: MonitorIncidentKind; summary: string }
  | { type: "resolve"; incidentId: string; kind: MonitorIncidentKind };

const ERROR_LABELS: Record<string, string> = {
  timeout: "délai dépassé",
  dns: "nom de domaine introuvable",
  connection: "connexion impossible",
  tls: "erreur TLS",
  too_many_redirects: "trop de redirections",
};

export function downSummary(check: Pick<CheckSnapshot, "httpStatus" | "errorCode">) {
  if (check.httpStatus !== null) {
    return `Site indisponible : HTTP ${check.httpStatus}.`;
  }
  const label = check.errorCode ? ERROR_LABELS[check.errorCode] : null;
  return label ? `Site injoignable : ${label}.` : "Site injoignable.";
}

export function sslSummary(state: SslState, expiresAt: Date | null, now: Date) {
  if (state === "expired") {
    return "Certificat SSL expiré.";
  }
  if (state === "invalid") {
    return "Certificat SSL invalide.";
  }
  const days = expiresAt ? civilDaysUntilParis(expiresAt, now) : null;
  if (days === null) {
    return "Certificat SSL bientôt expiré.";
  }
  return days === 0 ? "Certificat SSL expire aujourd'hui." : `Certificat SSL expire dans ${days} j.`;
}

/**
 * Transitions d'incidents après un contrôle. UNKNOWN (URL refusée, DNS indisponible côté worker)
 * n'ouvre ni ne ferme rien. Le SSL n'est évalué que si le certificat a été lu lors d'un contrôle abouti (pas UNKNOWN).
 */
export function planIncidentActions(
  check: CheckSnapshot,
  openIncidents: readonly OpenIncident[],
  now: Date,
): IncidentAction[] {
  const actions: IncidentAction[] = [];
  const openOf = (kind: MonitorIncidentKind) => openIncidents.filter((incident) => incident.kind === kind);

  const openDown = openOf("DOWN");
  if (check.availability === "DOWN" && openDown.length === 0) {
    actions.push({ type: "open", kind: "DOWN", summary: downSummary(check) });
  } else if (check.availability === "UP") {
    for (const incident of openDown) {
      actions.push({ type: "resolve", incidentId: incident.id, kind: "DOWN" });
    }
  }

  const certificateRead =
    check.availability !== "UNKNOWN" && (check.sslValid !== null || check.sslExpiresAt !== null);
  if (certificateRead) {
    const state = sslState(check, now);
    const openSsl = openOf("SSL");
    if (state === "expiring" || state === "expired" || state === "invalid") {
      if (openSsl.length === 0) {
        actions.push({
          type: "open",
          kind: "SSL",
          summary: sslSummary(state, check.sslExpiresAt, now),
        });
      }
    } else if (state === "valid") {
      for (const incident of openSsl) {
        actions.push({ type: "resolve", incidentId: incident.id, kind: "SSL" });
      }
    }
  }

  return actions;
}

export type MonitoringAlertKind = "down" | "ssl";

export type MonitoringAlert = {
  kind: MonitoringAlertKind;
  message: string;
};

/** Alertes dérivées du dernier contrôle (source unique pour /sites et /). */
export function monitoringAlerts(
  check: {
    availability: MonitorAvailability | null;
    httpStatus: number | null;
    errorCode?: string | null;
    sslValid: boolean | null;
    sslExpiresAt: Date | null;
  } | null,
  now: Date,
): MonitoringAlert[] {
  if (!check) {
    return [];
  }

  const alerts: MonitoringAlert[] = [];
  if (check.availability === "DOWN") {
    alerts.push({
      kind: "down",
      message: downSummary({ httpStatus: check.httpStatus, errorCode: check.errorCode ?? null }),
    });
  }

  const state = sslState(check, now);
  if (state === "expiring" || state === "expired" || state === "invalid") {
    alerts.push({ kind: "ssl", message: sslSummary(state, check.sslExpiresAt, now) });
  }
  return alerts;
}
