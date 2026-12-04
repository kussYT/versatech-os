const PARIS = "Europe/Paris";

const timeFormat = new Intl.DateTimeFormat("fr-FR", {
  timeZone: PARIS,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const dayFormat = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "UTC",
  weekday: "long",
  day: "numeric",
  month: "long",
});

/** « HH:mm » à Paris pour un instant ISO renvoyé par le serveur. `null` si illisible. */
export function formatParisTime(iso: string): string | null {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : timeFormat.format(date);
}

/** « vendredi 4 décembre » pour un `civilDate` `YYYY-MM-DD` fourni par le serveur (aucun calcul de fuseau). */
export function formatCivilDate(civilDate: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(civilDate);
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12));
  return Number.isNaN(date.getTime()) ? null : dayFormat.format(date);
}
