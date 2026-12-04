# ADR-015 — Jeton d'accès pour `/api/v1`

Statut : accepté pour le pilote Codex sur données fictives.

## Décision

Le contrat `/api/v1` accepte deux identités, jamais mélangées sur un même appel :

- le cookie `vt_os_session` (ADR-013) pour un utilisateur `ADMIN` ou `MEMBER` du navigateur ;
- un jeton Bearer opaque pour une intégration externe.

Le jeton est `vos_` suivi de 32 octets aléatoires en base64url. PostgreSQL ne stocke que `tokenHash`, l'empreinte SHA-256 du secret complet. Le secret n'est pas réversible et n'est pas écrit dans `ActivityLog`, les logs applicatifs, ni la documentation. Il est remis une seule fois à l'administrateur qui l'émet.

Chaque jeton a une date d'expiration obligatoire, au plus 90 jours, et peut être révoqué. Son périmètre est explicite : un sous-ensemble de `projects.search`, `tasks.create`, `notes.create`, `today.read`, `cockpit.read`, et une liste de projets. Une liste vide n'autorise aucun projet. Il n'existe pas de jeton « tous les projets ».

Si l'en-tête `Authorization` est présent, il est le seul moyen d'authentification de l'appel. Un jeton inconnu, mal formé, expiré ou révoqué répond **401**. Le cookie n'est pas consulté dans ce cas.

## Droits

L'application des droits se fait dans les services, pas dans le client.

- La recherche ne renvoie que les projets de la liste.
- Une tâche ou une note vise le projet de l'URL. S'il n'est pas dans la liste, **403**, sans indiquer s'il existe.
- S'il est dans la liste mais absent de la base, **404**.
- « Aujourd'hui » est disponible pour le jeton. Le jour civil reste `Europe/Paris`. Les projets actifs, leur prochaine action et le compteur de rendez-vous ne comptent que les projets autorisés. Un rendez-vous sans `projectId` est hors périmètre et ne compte pas. Une visite terrain n'est pas un événement `MEETING` : elle reste hors compteur, comme pour l'accueil.
- « Cockpit » (`cockpit.read`) est une lecture composée : rendez-vous du jour, tâches, tickets Plane, résumé PR/CI et alertes sites. Pour un jeton, chaque section est filtrée par la liste de projets (rendez-vous et tâches par `projectId`, Plane par projet lié, GitHub par dépôt du projet, alertes par projet du site). Les tâches « perso » n'existent que pour une session.

Un utilisateur du navigateur n'est pas limité par projet : le schéma n'a toujours pas d'ACL par utilisateur.

## Journal

`ActivityLog.integrationId` identifie l'intégration. `actorId` reste vide pour ces écritures. La tâche créée n'a pas d'assigné utilisateur. La note a `integrationId` et pas d'`authorId`. L'émission et la révocation sont journalisées par l'administrateur, avec le nombre d'opérations et de projets, jamais le secret ni son empreinte.

L'idempotence VOS-03 est inchangée pour un utilisateur. Pour une intégration, la clé est propre à cette intégration : le même `requestId` ne rejoue pas la tâche d'un autre acteur.

## Administration

Seul un `ADMIN` émet ou révoque.

- Actions serveur `issueApiAccessToken` et `revokeApiAccessToken`, après `requireActor()`.
- Scripts locaux `npm run db:issue-api-token` et `npm run db:revoke-api-token`. Ils refusent `NODE_ENV=production` et toute base dont le nom ne finit pas par `_test`. Le secret sort une fois sur la sortie standard. La révocation prend l'identifiant de ligne `API_TOKEN_ID`, pas le secret.

## Écran d'administration (W-6, VTOS-26)

Le modèle de menace ne change pas. `/parametres/widget` (page `ADMIN` seulement, `notFound()` sinon) émet et révoque le jeton `cockpit.read` du widget bureau, en production, sans script.

- Émission : action `issueCockpitWidgetToken`, qui passe par `requireActor()` puis `issueApiToken`. L'opération est fixée à `cockpit.read`. La date d'expiration est calculée côté serveur (60 jours par défaut, 1 à 90 jours entiers) : l'horloge du navigateur n'intervient pas.
- Périmètre : « tous les projets » énumère les projets existants au moment de l'émission, car il n'existe pas de jeton sans liste. Au-delà de 50 projets, ou s'il n'y en a aucun, l'écran impose une sélection. Un projet créé ensuite n'est pas couvert : réémettre.
- Secret : renvoyé une seule fois dans la réponse de l'action, gardé dans l'état du composant, jamais dans l'URL, le stockage du navigateur ni un journal. Le serveur ne garde que l'empreinte. La liste des jetons actifs n'expose ni le secret ni l'empreinte.
- Révocation et rotation : `revokeApiAccessToken` depuis la liste, ou case « révoquer les jetons actifs du widget » à l'émission (seulement l'intégration « Widget bureau Windows »). Journal inchangé : `api_token.issued` / `api_token.revoked`, avec compteurs seulement.

## Hors de ce pilote

Pas de connexion Codex, pas de widget, pas d'OAuth, pas de clé d'API distincte du jeton. `/api/ai` reste sur la redirection de connexion.
