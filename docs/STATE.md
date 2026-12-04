# État du sprint VersaTech OS — 3 décembre 2026

## Navigation mobile

Fusionnée sur `main` par la pull request #14, commit de fusion `ae5eafd`. Chromium headless avait validé `4b47b6d` (320, 390, 430 et 1280 px) et `npm test` y passait **554/554**. Le correctif `91f4f64` remplace le libellé « Nouveau » par un + à droite ; les 3 tests de mise en page passent, et le menu a été ouvert dans le navigateur de l’IDE. Safari iPhone n’a pas été testé. Aucun workflow GitHub ni protection de branche. Pas de déploiement.

## API VOS v1 — pilote local, non publié

Branche `feat/vos-api-v1`, HEAD `ae5eafd` plus le diff non commité. `main` est intégré. Aucun push, aucune pull request, aucun déploiement.

ADR-015 ajoute un jeton Bearer opaque pour `/api/v1`. Seule l’empreinte SHA-256 est stockée. Le jeton expire en 90 jours maximum, se révoque, et porte une liste explicite d’opérations et de projets. Le cookie `vt_os_session` reste valable. Un Bearer invalide refuse l’appel même si le cookie est bon.

Les quatre routes appliquent ce périmètre. La recherche filtre les projets. La tâche et la note vérifient le projet de l’URL (403 hors liste, 404 s’il est autorisé mais absent). « Aujourd’hui » reste disponible : projets actifs, prochaine action et compteur de rendez-vous sont limités aux projets du jeton. Un rendez-vous sans projet ne compte pas. Une visite terrain ne compte pas. Les écritures ont `ActivityLog.integrationId` et pas d’`actorId`.

Émission et révocation : un `ADMIN`, via l’écran `/parametres/widget` (W-6 / VTOS-26), `issueApiAccessToken` / `revokeApiAccessToken`, ou `npm run db:issue-api-token` et `npm run db:revoke-api-token` (base `*_test` seulement). Le secret n’est pas dans Git.

### Vérifications du 3 décembre

Base fictive `vos_api_v1_test` uniquement. Migration `20261203223000_api_access_token` appliquée là, et nulle part ailleurs.

| Contrôle | Résultat |
| --- | --- |
| Typecheck | passe |
| Lint | passe |
| Suite | `npm test` **567/567** |
| HTTP `127.0.0.1:3102` | le script `scripts/vos-api-http-pilot.ts` passe |

HTTP constaté : 401 sans jeton, jeton inconnu, mal formé, expiré, révoqué, et Bearer invalide accompagné d’un cookie. 403 opération absente et projet hors périmètre. Le jeton autorisé cherche un seul projet, crée une tâche, la rejoue (une ligne, un journal), reçoit 409 si le contenu change, ajoute une note isolée, et lit Aujourd’hui le 3 décembre 2026 avec 1 rendez-vous et le seul projet autorisé. Le cookie sans Bearer voit les deux projets fictifs.

## VOS-04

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
