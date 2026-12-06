# VersaTech OS — passe graphique (VA-68)

Date : 2026-12-06 · Branche `cursor/vos-design-pass-c9e0`

## Références

| Source | Rôle |
| --- | --- |
| `docs/vos-maquettes/VOS-brief-Cursor.md` | Tokens + périmètre habillage |
| `docs/vos-maquettes/VOS-maquette.html` | Démo interactive (Aujourd’hui / Clients / Analytique) |
| PNG Aujourd’hui (bleu nuit + variante électrique), Clients, Analytique | Cibles visuelles shell |
| Brief fiche client (Marius, 2026-12-06) | Fiche une colonne |

## Avant → après

### Shell / tokens

| Avant | Après |
| --- | --- |
| Fond clair + auras violet / rose / cyan | Canvas bleu nuit → stage → mist (`#243e66` → `#7c9bbe` → `#d1e1f4`) |
| Primary iOS `#007aff` | Accent électrique `#204CE8` / `#2C62CF` |
| Sidebar glass claire | Rail nuit verre (`vos-sidebar`), item actif pastille blanc argenté |
| Glass blanc générique | Verre blanc argenté (dégradé `#FBFDFF` → `#D8E5F4`, liseré blanc, rayon ~22 px) |

Fichiers : `src/app/globals.css`, `src/components/layout/app-sidebar.tsx`, `nav-item.tsx`, `mobile-nav-drawer.tsx`.

Écrans maquette ciblés pour le chrome : **Aujourd’hui**, **Clients**, **Analytique** (palette nuit ; la variante « bleu électrique » reste un accent, pas un second thème livré).

### Fiche client (`/entreprises/[id]`)

| Avant | Après |
| --- | --- |
| Mini-dashboard à onglets (Vue d’ensemble / Projet / Documents / Maintenance / Historique) | **Une colonne** `max-width ~42rem` |
| Header actions génériques | Header verre : nom, contact, statut, **Ajouter une note** |
| « Prochaine relance » carte neutre | Bloc **prochaine action** bleu électrique (titre + date CRM) |
| Projets / devis / finances éclatés | Lignes **projet · état · devis** ; solde seulement si ledger paiements ; maintenance séparée |
| Documents / historique en onglets | `<details>` repliés sous le fold |
| — | Pas de graphiques sur la fiche (inchangé ; charts restent Clients / Analytics) |

Helpers testés : `src/lib/crm/company-fiche.ts` (+ `.test.ts`). Exemple Maro (« Revoir les photos… », « Site vitrine · … · Devis signé : 600 € ») = fixture de test uniquement — pas injecté en prod.

## Hors scope (volontaire)

- Overlay widget bureau (tokens widget inchangés).
- Second thème « bleu électrique » toggle.
- Changement de police (Geist conservé ; question ouverte pour Marius).
- Faux montants / fausse prochaine action.

## Captures

Dossier store : `/cursor/stores/bc-6a58aabf-4976-4dac-bd0a-9ab1be51b613/media/vos-design-pass/`

| Fichier | Contenu |
| --- | --- |
| `ref-*-bleu-nuit.png` | PNG maquettes Marius (référence) |
| `vos-design-pass-maquette-{today,clients,analytics}.png` | Captures HTML maquette |
| `vos-design-pass-fiche-preview.png` | Preview statique fiche 1 colonne (exemple Maro hors prod) |
| `fiche-preview.html` | Source de la preview |

Pas de capture app live authentifiée dans cet environnement (session CRM requise).

## Questions ouvertes pour Marius

1. **Typo** : garder Geist, ou passer à une famille plus proche de la maquette HTML ?
2. **Thème** : livrer uniquement la DA nuit + accent électrique, ou un toggle nuit / électrique ?
3. **Clients list** : maquette en cartes + barres / donut — la vue actuelle reste liste/table ; faut-il un second lot analytique Clients ?
