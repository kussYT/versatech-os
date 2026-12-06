# VersaTech OS — fond ambient flou (VA-73)

Date : 2026-12-06 · Branche `cursor/vos-ambient-background-3f07` · base `main` (post PR #43 motion).

## Intention

Remplacer le fond canvas à **dégradé linéaire** (axe unique stage → mist) par une **wash organique** : blobs irréguliers bleu nuit / argent / blanc, floutés comme un verre dépoli, sans saturer d’accent électrique.

## Implémentation

| Élément | Rôle |
| --- | --- |
| `--vos-ambient-base` | Teinte de secours / `html`·`body`·`.app-canvas` |
| `--vos-ambient-blobs` | 9 `radial-gradient` ellipses asymétriques (nuit, stage, mist, blanc) |
| `--vos-ambient-blur` | Flou CSS (~68 px) sur `.app-canvas::before` |
| `.app-canvas::after` | Voile mist léger non flouté pour la lisibilité |

Fichier unique : `src/app/globals.css`. Shell inchangé (`app-canvas` dans `app-shell.tsx`). CSS-only, **statique** (rien à couper pour `prefers-reduced-motion`).

Palette des blobs : `#FBFDFF` / `#D8E5F4` / `#7C9BBE` / `#243E66` et proches — **pas** `#204CE8` en fond.

## Hors scope

- Composition Aujourd’hui (PR #44) / fiche client
- Widget bureau (`widget-glass.css`)
- Redesign des panneaux verre (opacité / blur inchangés)

## Tests

`src/components/layout/ambient-background.layout.test.ts` — pas de `linear-gradient` sur le canvas ambient, ≥6 radials, accent électrique absent du wash.
