# VersaTech OS — motion polish (VA-70)

Date : 2026-12-06 · Branche `cursor/vos-motion-polish-4f2f` · base `main` (post PR #42 DA).

## Intention

Animations de présentation uniquement : compteurs, barres, entrées de page, hovers. Aucune donnée inventée. Cohérent avec la DA bleu nuit / verre / accent `#204CE8`. Overlay widget **hors scope**.

## Primitives

| Primitive | Fichier | Rôle |
| --- | --- | --- |
| `CountUp` | `src/components/motion/count-up.tsx` | 0 → valeur affichée à l’entrée viewport |
| `PageEnter` / `AnimateIn` | `src/components/motion/animate-in.tsx` | Fade + slide soft |
| `GrowBars` | `src/components/motion/grow-bars.tsx` | Conteneur viewport pour barres |
| `parseDisplayValue` | `src/lib/motion/parse-display-value.ts` | Parse fr-FR (€, %, entiers) sans inventer |

CSS : classes `vos-*` dans `src/app/globals.css` (`--vt-duration-enter`, `--vt-duration-bar`, `--vos-hover-glow`, …).

Pas de dépendance lourde (pas de framer-motion) : CSS + `requestAnimationFrame` + `IntersectionObserver`.

## Surfaces

1. **Compteurs** — `HomeKpis`, `KpiCard` (Analytique, Finances, Maintenance, …).
2. **Barres** — `CollectionsChart` (scaleY depuis le bas, stagger) ; `BarList` (scaleX, stagger).
3. **Pages** — `PageEnter` sur `/` (Aujourd’hui), `/clients`, `/analytics`, fiche `CompanyHub`.
4. **Hovers** — `vos-hover-lift` (cartes), `vos-row-hover` (lignes), `vos-nav-item` (rail), boutons primary/secondary glow électrique.

## Accessibilité

`prefers-reduced-motion: reduce` → durées à `0ms`, état final immédiat (compteur à la valeur, barres à l’échelle 1, pas d’animation de page). Hovers sans translate.

## Tests

- `src/lib/motion/parse-display-value.test.ts`
- `src/components/motion/motion.layout.test.ts`

## Hors scope

- Widget bureau / `widget-glass.css`
- Redesign layout ou palette (déjà VA-68)
- Faux KPI / montants
