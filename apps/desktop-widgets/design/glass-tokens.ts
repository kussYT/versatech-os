/**
 * Jetons « glass » des widgets bureau : source unique pour la PWA `/widget` (CSS) et les Adaptive Cards (Widget Board).
 *
 * - PWA : `glassCssVariables()` produit le fichier `src/components/widget/glass-tokens.generated.css`
 *   (`npm run widgets:glass`), consommé par `src/components/widget/widget-glass.css`.
 * - Cartes : `ADAPTIVE_GLASS` fixe ce que le Widget Board sait réellement exprimer (couleurs nommées, styles de
 *   conteneur, image de fond). Le flou et la transparence réels sont un effet du système (Mica / acrylique) : une
 *   Adaptive Card ne peut pas les produire. L'image de fond `glass-bg.png` en donne l'illusion.
 *
 * Aucune donnée métier ici. Aligné sur la DA bleu nuit / électrique de `src/app/globals.css`
 * (`--electric #204ce8`, surfaces blanc/argent) tout en restant **verre HUD** (pas le cockpit nacré).
 * Direction : verre froid bleu-argent (pas de violet, pas cream/terracotta).
 */

export type GlassTheme = {
  canvasBase: string;
  /** Halos radiaux du fond (couleur CSS avec alpha), derrière les panneaux : sans eux, le flou n'a rien à flouter. */
  halos: readonly { color: string; at: string; size: string }[];
  panelBg: string;
  panelBgStrong: string;
  panelBorder: string;
  panelHighlight: string;
  panelShadow: string;
  rowHover: string;
  text: string;
  textMuted: string;
  textFaint: string;
  primary: string;
  accent: string;
  warning: string;
  danger: string;
  chipActiveBg: string;
  chipActiveText: string;
};

/** Thème clair / host natif : verre blanc-argent + accent électrique DA. */
export const GLASS_LIGHT: GlassTheme = {
  canvasBase: "#d8e5f4",
  halos: [
    { color: "rgb(32 76 232 / 0.22)", at: "8% 0%", size: "70% 55%" },
    { color: "rgb(90 155 230 / 0.36)", at: "94% 8%", size: "58% 48%" },
    { color: "rgb(183 201 222 / 0.42)", at: "100% 78%", size: "54% 44%" },
    { color: "rgb(251 253 255 / 0.55)", at: "0% 100%", size: "64% 50%" },
  ],
  panelBg: "rgb(249 251 255 / 0.42)",
  panelBgStrong: "rgb(249 251 255 / 0.58)",
  panelBorder: "rgb(255 255 255 / 0.72)",
  panelHighlight: "rgb(255 255 255 / 0.88)",
  panelShadow: "0 10px 36px rgb(18 39 72 / 0.14), 0 1px 2px rgb(18 39 72 / 0.08)",
  rowHover: "rgb(249 251 255 / 0.68)",
  text: "#102343",
  textMuted: "#3f5670",
  textFaint: "#45627f",
  primary: "#204ce8",
  accent: "#204ce8",
  warning: "#9a5000",
  danger: "#c5281c",
  chipActiveBg: "#204ce8",
  chipActiveText: "#ffffff",
};

/**
 * Thème sombre PWA uniquement. La coquille native `/widget/host` force le thème clair
 * (acrylique = wallpaper ; le dark OS ne doit pas transformer le HUD en panneau opaque sombre).
 */
export const GLASS_DARK: GlassTheme = {
  canvasBase: "#0c1a33",
  halos: [
    { color: "rgb(32 76 232 / 0.34)", at: "8% 0%", size: "68% 52%" },
    { color: "rgb(90 155 230 / 0.28)", at: "96% 6%", size: "60% 48%" },
    { color: "rgb(44 98 207 / 0.22)", at: "100% 70%", size: "54% 44%" },
    { color: "rgb(124 155 190 / 0.2)", at: "0% 100%", size: "62% 48%" },
  ],
  panelBg: "rgb(255 255 255 / 0.06)",
  panelBgStrong: "rgb(255 255 255 / 0.1)",
  panelBorder: "rgb(230 240 255 / 0.2)",
  panelHighlight: "rgb(255 255 255 / 0.18)",
  panelShadow: "0 10px 36px rgb(0 0 0 / 0.42), 0 1px 2px rgb(0 0 0 / 0.3)",
  rowHover: "rgb(234 241 255 / 0.16)",
  text: "#eaf1ff",
  textMuted: "#b8cae8",
  textFaint: "#a9bdd4",
  primary: "#8eb6ff",
  accent: "#8eb6ff",
  warning: "#ffb340",
  danger: "#ff8a82",
  chipActiveBg: "#204ce8",
  chipActiveText: "#ffffff",
};

export const GLASS_SHAPE = {
  blur: "blur(28px) saturate(1.35)",
  blurFallbackOpacity: 0.88,
  radiusPanel: "1.25rem",
  radiusRow: "0.875rem",
  radiusChip: "999px",
} as const;

/** Ce que les Adaptive Cards peuvent exprimer (Widget Board) : à valider sur Windows, voir SPIKE.md. */
export const ADAPTIVE_GLASS = {
  /** Chemin servi par l'instance (`public/widget/glass-bg.png`, généré par `npm run widgets:icons`). */
  backgroundImagePath: "/widget/glass-bg.png",
  /** `emphasis` : conteneur légèrement teinté par le thème Windows (clair / sombre), le plus proche d'un verre. */
  rowStyle: "emphasis",
  counterStyle: "emphasis",
  roundedCorners: true,
} as const;

type ThemeVars = Record<string, string>;

function themeVars(theme: GlassTheme): ThemeVars {
  return {
    "--wg-canvas": theme.canvasBase,
    "--wg-halos": theme.halos
      .map((halo) => `radial-gradient(ellipse ${halo.size} at ${halo.at}, ${halo.color}, transparent 64%)`)
      .join(", "),
    "--wg-panel-bg": theme.panelBg,
    "--wg-panel-bg-strong": theme.panelBgStrong,
    "--wg-panel-border": theme.panelBorder,
    "--wg-panel-highlight": theme.panelHighlight,
    "--wg-panel-shadow": theme.panelShadow,
    "--wg-row-hover": theme.rowHover,
    "--wg-text": theme.text,
    "--wg-text-muted": theme.textMuted,
    "--wg-text-faint": theme.textFaint,
    "--wg-primary": theme.primary,
    "--wg-warning": theme.warning,
    "--wg-danger": theme.danger,
    "--wg-chip-active-bg": theme.chipActiveBg,
    "--wg-chip-active-text": theme.chipActiveText,
  };
}

function block(selector: string, vars: ThemeVars, indent = ""): string {
  const lines = Object.entries(vars).map(([key, value]) => `${indent}  ${key}: ${value};`);
  return `${indent}${selector} {\n${lines.join("\n")}\n${indent}}`;
}

/**
 * Contenu exact de `glass-tokens.generated.css`.
 * Clair par défaut ; sombre selon le thème OS pour la PWA ; host natif toujours clair (verre sur wallpaper).
 */
export function glassCssVariables(): string {
  const shape: ThemeVars = {
    "--wg-blur": GLASS_SHAPE.blur,
    "--wg-radius-panel": GLASS_SHAPE.radiusPanel,
    "--wg-radius-row": GLASS_SHAPE.radiusRow,
    "--wg-radius-chip": GLASS_SHAPE.radiusChip,
  };
  return [
    "/* Généré par `npm run widgets:glass` depuis apps/desktop-widgets/design/glass-tokens.ts. Ne pas éditer. */",
    block(".wg-root", { ...shape, ...themeVars(GLASS_LIGHT) }),
    "@media (prefers-color-scheme: dark) {",
    block(".wg-root", themeVars(GLASS_DARK), "  "),
    "}",
    "/* Overlay natif : ignorer le dark OS — l'acrylique montre le fond d'écran. */",
    block(".wg-root.wg-host", themeVars(GLASS_LIGHT)),
    "",
  ].join("\n");
}
