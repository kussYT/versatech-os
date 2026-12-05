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
 * Direction visuelle : verre froid bleu-cyan (pas de violet, pas cream/terracotta).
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
  canvasBase: "#d9e7f6",
  halos: [
    { color: "rgb(56 189 248 / 0.48)", at: "6% 0%", size: "72% 58%" },
    { color: "rgb(14 165 233 / 0.42)", at: "94% 8%", size: "60% 48%" },
    { color: "rgb(45 212 191 / 0.28)", at: "100% 78%", size: "54% 44%" },
    { color: "rgb(125 211 252 / 0.45)", at: "0% 100%", size: "64% 50%" },
  ],
  panelBg: "rgb(255 255 255 / 0.34)",
  panelBgStrong: "rgb(255 255 255 / 0.48)",
  panelBorder: "rgb(255 255 255 / 0.62)",
  panelHighlight: "rgb(255 255 255 / 0.8)",
  panelShadow: "0 10px 36px rgb(20 48 84 / 0.12), 0 1px 2px rgb(20 48 84 / 0.06)",
  rowHover: "rgb(255 255 255 / 0.55)",
  text: "#102033",
  textMuted: "#34506a",
  textFaint: "#45627f",
  primary: "#055bb3",
  accent: "#055bb3",
  warning: "#9a5000",
  danger: "#c5281c",
  chipActiveBg: "#055bb3",
  chipActiveText: "#ffffff",
};

export const GLASS_DARK: GlassTheme = {
  canvasBase: "#07101c",
  halos: [
    { color: "rgb(14 165 233 / 0.38)", at: "8% 0%", size: "70% 55%" },
    { color: "rgb(56 189 248 / 0.32)", at: "96% 6%", size: "62% 50%" },
    { color: "rgb(45 212 191 / 0.18)", at: "100% 70%", size: "56% 46%" },
    { color: "rgb(125 211 252 / 0.24)", at: "0% 100%", size: "62% 48%" },
  ],
  panelBg: "rgb(255 255 255 / 0.06)",
  panelBgStrong: "rgb(255 255 255 / 0.1)",
  panelBorder: "rgb(255 255 255 / 0.14)",
  panelHighlight: "rgb(255 255 255 / 0.2)",
  panelShadow: "0 10px 36px rgb(0 0 0 / 0.4), 0 1px 2px rgb(0 0 0 / 0.28)",
  rowHover: "rgb(255 255 255 / 0.14)",
  text: "#eef6ff",
  textMuted: "#a9bdd4",
  textFaint: "#7f95ad",
  primary: "#5cbcff",
  accent: "#5cbcff",
  warning: "#ffb340",
  danger: "#ff7b70",
  chipActiveBg: "#1a74d8",
  chipActiveText: "#ffffff",
};

export const GLASS_SHAPE = {
  blur: "blur(28px) saturate(1.55)",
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
