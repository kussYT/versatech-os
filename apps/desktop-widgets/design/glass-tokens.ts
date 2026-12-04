/**
 * Jetons « glass » des widgets bureau : source unique pour la PWA `/widget` (CSS) et les Adaptive Cards (Widget Board).
 *
 * - PWA : `glassCssVariables()` produit le fichier `src/components/widget/glass-tokens.generated.css`
 *   (`npm run widgets:glass`), consommé par `src/components/widget/widget-glass.css`.
 * - Cartes : `ADAPTIVE_GLASS` fixe ce que le Widget Board sait réellement exprimer (couleurs nommées, styles de
 *   conteneur, image de fond). Le flou et la transparence réels sont un effet du système (Mica / acrylique) : une
 *   Adaptive Card ne peut pas les produire. L'image de fond `glass-bg.png` en donne l'illusion.
 *
 * Aucune donnée métier ici. Cohérent avec `--glass-*` de `src/app/globals.css`.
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

export const GLASS_LIGHT: GlassTheme = {
  canvasBase: "#e9eefb",
  halos: [
    { color: "rgb(167 139 250 / 0.55)", at: "8% 0%", size: "70% 55%" },
    { color: "rgb(56 189 248 / 0.5)", at: "96% 6%", size: "62% 50%" },
    { color: "rgb(251 146 120 / 0.34)", at: "100% 70%", size: "56% 46%" },
    { color: "rgb(125 211 252 / 0.5)", at: "0% 100%", size: "62% 48%" },
  ],
  panelBg: "rgb(255 255 255 / 0.42)",
  panelBgStrong: "rgb(255 255 255 / 0.6)",
  panelBorder: "rgb(255 255 255 / 0.7)",
  panelHighlight: "rgb(255 255 255 / 0.85)",
  panelShadow: "0 8px 32px rgb(31 41 80 / 0.12), 0 1px 3px rgb(31 41 80 / 0.06)",
  rowHover: "rgb(255 255 255 / 0.62)",
  text: "#14161f",
  textMuted: "#4a4d5c",
  textFaint: "#6b6f80",
  primary: "#0a68e0",
  accent: "#0a68e0",
  warning: "#9a5000",
  danger: "#c5281c",
  chipActiveBg: "#0a68e0",
  chipActiveText: "#ffffff",
};

export const GLASS_DARK: GlassTheme = {
  canvasBase: "#070a18",
  halos: [
    { color: "rgb(99 102 241 / 0.5)", at: "8% 0%", size: "70% 55%" },
    { color: "rgb(14 165 233 / 0.42)", at: "96% 6%", size: "62% 50%" },
    { color: "rgb(236 72 153 / 0.22)", at: "100% 70%", size: "56% 46%" },
    { color: "rgb(56 189 248 / 0.28)", at: "0% 100%", size: "62% 48%" },
  ],
  panelBg: "rgb(255 255 255 / 0.08)",
  panelBgStrong: "rgb(255 255 255 / 0.13)",
  panelBorder: "rgb(255 255 255 / 0.16)",
  panelHighlight: "rgb(255 255 255 / 0.22)",
  panelShadow: "0 8px 32px rgb(0 0 0 / 0.45), 0 1px 3px rgb(0 0 0 / 0.3)",
  rowHover: "rgb(255 255 255 / 0.16)",
  text: "#f4f6ff",
  textMuted: "#b4b9d0",
  textFaint: "#8d93ad",
  primary: "#5aa9ff",
  accent: "#5aa9ff",
  warning: "#ffb340",
  danger: "#ff7b70",
  chipActiveBg: "#1f6fe0",
  chipActiveText: "#ffffff",
};

export const GLASS_SHAPE = {
  blur: "blur(24px) saturate(1.4)",
  blurFallbackOpacity: 0.9,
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

/** Contenu exact de `glass-tokens.generated.css` (clair par défaut, sombre selon le thème Windows). */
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
    "",
  ].join("\n");
}
