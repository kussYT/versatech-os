# État du sprint VersaTech OS — VOS-04, 3 décembre 2026

## État

- La branche `sprint/vos-04` part de `bc41f64` (`sprint/vos-01-03`), elle-même au-dessus de `refactor/v23-baseline`. VOS-01 à VOS-03 restent sur `sprint/vos-01-03`.
- **VOS-04 est vérifié sur données fictives.** L’accueil retient une prochaine tâche ouverte par projet. Une tâche déjà affichée ne revient pas dans le calendrier. Seuls les événements `MEETING` comptent comme rendez-vous.
- Après la revue Chromium, les événements locaux sans `syncStatus` restent dans le calendrier, et un événement qui n’est pas une réunion garde son libellé (un point administratif s’affiche « Administratif »).
- VOS-03 reste validé tel que consigné sur `sprint/vos-01-03`. L’aller-retour Google Agenda n’a pas été rejoué.

## Vérifications

| Contrôle | Résultat |
| --- | --- |
| Typecheck | `npm run typecheck` passe. |
| Lint | ESLint sur le dépôt passe. |
| Suite de tests | `npm test` réussit **551/551**. Les 4 tests de `project-focus` sont inclus via `schema.test.ts`. |
| Chromium, base `vos04_test` | Journée vide, tâche en retard unique, minuit Paris, prochaines échéances et visite terrain hors RDV sont cohérents. Détail ci-dessous. |

Base fictive uniquement : PostgreSQL du sprint, socket `/home/marius/versatech-sprint/pgsocket`, port 55439, base `vos04_test`, 12 migrations appliquées. Next.js d’essai sur `http://127.0.0.1:3421`. Le script `versatech-vos04-browser.mjs` est à côté du clone. Aucun accès à la base de production.

### Accueil fictif

- Journée vide : « 0 rendez-vous », « Aucun rendez-vous prévu aujourd’hui. », « Aucun événement à venir », « Aucun projet actif », pas de tournée.
- Projet sans tâche ouverte : « Aucune tâche ouverte », « Progression non disponible », échéance du projet au 7 décembre 2026 visible dans la fiche et dans le calendrier. Le compteur reste à 0.
- Tâche urgente due 1 ms avant le minuit de Paris (2 décembre) : une seule fois, « En retard · 2 déc. 2026 », absente du calendrier. La tâche basse de même échéance n’est pas retenue.
- Tâche à 00:30 Paris : « Aujourd’hui · 3 déc. 2026 », une seule fois. Son heure est déjà passée, elle ne réapparaît pas dans les prochaines échéances.
- Ordre du calendrier : RDV encore à venir, point administratif, tâche de demain 09:00, jalon à J+3 12:00, échéance de projet du 7 décembre.
- Visite terrain « Atelier fictif du quai » : tournée « 1 prévu · 0 visité · 1 restant », absente du calendrier, non comptée dans les rendez-vous. Le prospect récent apparaît comme action prioritaire, pas comme RDV.
- Réunion qui se termine pile au minuit de Paris : ni comptée, ni listée. Réunion de 00:10 à 00:40 et réunion encore à venir : le bandeau indique **2 rendez-vous**. Seule la réunion à venir est dans le calendrier, libellée RDV. Le point administratif est listé et ne change pas ce compteur.

## Trois prochaines actions proposées

1. Rejouer la migration additive VOS-03 sur une recette autorisée et vérifier la création, la lecture et l’historique avec deux projets fictifs du même client.
2. Quand une recette et un agenda de test seront autorisés, créer puis modifier un RDV fictif et vérifier qu’un seul événement Google est conservé, y compris un événement `remote_deleted`.
3. Vérifier sur cette recette qu’une tâche en retard n’apparaît qu’une fois et qu’une visite terrain ne compte pas comme rendez-vous.
