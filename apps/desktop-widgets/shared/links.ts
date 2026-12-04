/** Chemins Versatech OS (ADR-016 §4). Aucun jeton, aucune session, aucune donnée client hors identifiant de projet. */
export const WIDGET_PATHS = {
  home: "/",
  tasks: "/taches",
  tour: "/tournee",
  calendar: "/calendrier",
  followUps: "/relances",
  settings: "/parametres",
  widget: "/widget",
  login: "/connexion",
} as const;

export function projectPath(projectId: string): string {
  return `/projets/${encodeURIComponent(projectId)}`;
}

/** Chemin de reconnexion pour la PWA : revient sur le widget après connexion (`safeRedirectPath`). */
export function loginPathForWidget(): string {
  return `${WIDGET_PATHS.login}?from=${encodeURIComponent(WIDGET_PATHS.widget)}`;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Adresse de l'instance Versatech OS (valeur non secrète).
 * HTTPS obligatoire, sauf boucle locale pour le développement. Refuse identifiants, requête et fragment.
 * Retourne l'origine (sans `/` final) ou `null`.
 */
export function normalizeBaseUrl(input: string | null | undefined): string | null {
  const raw = input?.trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const secure = url.protocol === "https:";
  const localHttp = url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname);
  if (!secure && !localHttp) return null;
  if (url.username || url.password || url.search || url.hash) return null;
  if (url.pathname !== "/" && url.pathname !== "") return null;
  return url.origin;
}

/**
 * Lien final. `baseUrl` vide : lien relatif (PWA, même origine).
 * Un chemin qui ne commence pas par `/` ou qui vise un autre hôte (`//`) est refusé.
 */
export function deepLink(baseUrl: string, path: string): string {
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) {
    throw new Error("Chemin de lien invalide.");
  }
  return baseUrl ? `${baseUrl}${path}` : path;
}
