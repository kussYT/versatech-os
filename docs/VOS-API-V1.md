# API VOS v1

Contrat HTTP du premier lot externe. Il couvre la recherche de projet, la création de tâche, l’ajout de note, la lecture « Aujourd’hui » et la lecture « Cockpit » (VTOS-15). Le branchement ChatGPT ne fait pas partie de ce contrat. Les widgets bureau Windows (VTOS-17, `apps/desktop-widgets/`) sont un consommateur de `GET /api/v1/cockpit` ; ils n'ajoutent aucune route à `/api/v1`.

Les exemples utilisent des sociétés, des projets et des clés fictifs. Aucun montant ni KPI de production n’est renvoyé par ces quatre opérations.

## Authentification

Deux identités, détaillées dans ADR-015.

- Cookie `vt_os_session` pour un utilisateur `ADMIN` ou `MEMBER`. Un rôle hors de ces deux valeurs reçoit **403**. Pas d’ACL par projet pour cet utilisateur.
- Jeton `Authorization: Bearer` pour une intégration. Le serveur ne garde que l’empreinte SHA-256. Le jeton expire (90 jours maximum) et peut être révoqué. Son périmètre est une liste d’opérations et de projets.

Sans cookie et sans en-tête `Authorization`, le proxy répond **401** JSON, sans rediriger vers `/connexion`. Si l’en-tête est présent mais le jeton est inconnu, mal formé, expiré ou révoqué, la route répond **401** et n’utilise pas le cookie. Une opération ou un projet hors périmètre répond **403**. Un projet autorisé mais absent répond **404**.

`/api/v1` n’est pas dans `isPublicPath()`. `/api/ai` non plus.

L’émission et la révocation sont réservées à un `ADMIN` : écran `/parametres/widget` (jeton `cockpit.read` du widget bureau, action `issueCockpitWidgetToken`), actions `issueApiAccessToken` / `revokeApiAccessToken`, ou les scripts `npm run db:issue-api-token` et `npm run db:revoke-api-token` (base de test uniquement). Le secret est affiché une fois. Il ne figure pas dans Git.

Les écritures d’une intégration ont `ActivityLog.integrationId` renseigné et `actorId` vide.

## Enveloppe

Succès :

```json
{ "ok": true, "data": {} }
```

Erreur :

```json
{
  "ok": false,
  "code": "VALIDATION",
  "message": "Vérifiez les champs de la tâche.",
  "fieldErrors": { "requestId": ["La clé d'idempotence doit être 32 caractères hexadécimaux."] }
}
```

`fieldErrors` n’est présent que lorsqu’un champ est en cause.

| Code | HTTP | Quand |
| --- | --- | --- |
| `AUTH_REQUIRED` | 401 | Pas de session valable |
| `FORBIDDEN` | 403 | Session présente, rôle non opérateur |
| `VALIDATION` | 400 | Corps, requête ou identifiant illisible |
| `NOT_FOUND` | 404 | Projet ciblé absent |
| `CONFLICT` | 409 | Même clé d’idempotence, contenu différent |
| `DEPENDENCY` | 500 | Échec technique, sans détail interne |

Les lectures réussies et les rejeux idempotents répondent **200**. Une recherche sans candidat est un succès (`status: "none"`), pas une erreur.

## Recherche de projet

`GET /api/v1/projects/search?q=`

Lecture seule. Réutilise `SearchService.searchProjects` : le texte est comparé au nom du projet ou au nom du client (`Company`), sans la description. Deux caractères minimum, 80 maximum, espaces resserrés.

Réponse `data` :

| Champ | Sens |
| --- | --- |
| `query` | Texte normalisé |
| `status` | `none`, `unique` ou `ambiguous` |
| `selectionRequired` | `true` seulement si `ambiguous` |
| `projects` | Candidats, au plus 6 |

Chaque candidat ne contient que `id`, `name` et `company` (`id`, `name`). Pas de montant, pas de description, pas de lien.

Si `selectionRequired` est vrai, le client présente les candidats et attend un choix. Cette route n’écrit rien.

## Créer une tâche

`POST /api/v1/projects/{projectId}/tasks`

Le projet est celui de l’URL. Un `projectId` dans le JSON est refusé. Réutilise `TaskService.createTask` : la société et l’opportunité éventuelle sont copiées depuis le projet, la tâche naît `TODO`, et le journal `task.created` porte l’acteur.

Corps :

| Champ | Règle |
| --- | --- |
| `title` | Obligatoire |
| `requestId` | Obligatoire. 32 caractères hexadécimaux minuscules. Clé d’idempotence VOS-03 |
| `priority` | Optionnel : `LOW`, `NORMAL`, `MEDIUM`, `HIGH`, `URGENT`. Défaut `NORMAL` |
| `dueAt` | Optionnel. Instant ISO UTC (`Date.toISOString()`) ou `null` |
| `description` | Optionnel, texte ou `null` |

Réponse `data` : `taskId`, `projectId`, `companyId`.

Même clé et même contenu (titre, description, priorité, échéance, projet) : la même tâche, un seul journal. Même clé et contenu différent : **409**, aucun second journal. Deux appels simultanés avec la même clé et le même contenu créent une seule tâche et un seul journal.

## Ajouter une note

`POST /api/v1/projects/{projectId}/notes`

Le projet est celui de l’URL. Réutilise `createProjectNote` : la note est rattachée à ce `projectId`, pas au client. Deux projets du même client restent isolés.

Corps : `{ "body": "…" }`. Texte obligatoire, 4 000 caractères maximum. Un champ supplémentaire est refusé.

Réponse `data` : `projectId`, `noteId`.

Le journal `project.note_added` a pour `entityId` la note et pour métadonnée le `projectId` demandé.

## Lire Aujourd’hui

`GET /api/v1/today`

Lecture seule. L’instant est celui du serveur. Le client ne choisit pas le jour. Le jour civil vient de `src/lib/dates.ts` (`Europe/Paris`).

La composition est celle de l’accueil VOS-04 (`loadDashboardHomeData`) :

- `appointments` reprend `summary.agendaCount`, donc `countTodayAppointments`. Seuls les événements `MEETING` qui chevauchent le jour civil comptent. Une visite terrain, un point administratif, une tâche ou une relance ne comptent pas. Une réunion qui se termine pile au minuit de Paris ne compte pas pour le jour qui commence.
- `activeProjects[].nextAction` reprend `nextProjectAction` : une tâche ouverte (`TODO` ou `IN_PROGRESS`) par projet actif. `timing` vaut `overdue`, `today`, `upcoming` ou `unscheduled`.
- `empty` est vrai seulement s’il n’y a aucun projet actif et aucun rendez-vous.

Réponse `data` :

| Champ | Sens |
| --- | --- |
| `generatedAt` | Instant ISO de la lecture |
| `civilDate` | `YYYY-MM-DD` à Paris |
| `timezone` | `Europe/Paris` |
| `appointments` | Nombre de rendez-vous du jour |
| `activeProjects` | `id`, `name`, `status`, `company`, `nextAction` |
| `empty` | Journée sans projet actif et sans rendez-vous |

`nextAction` contient `id`, `title`, `dueAt`, `priority`, `timing`, ou `null` s’il n’y a pas de tâche ouverte.

## Lire le cockpit

`GET /api/v1/cockpit` — opération `cockpit.read`.

Lecture seule, compacte. L’instant est celui du serveur ; le jour civil vient de `src/lib/dates.ts` (`Europe/Paris`). Authentification : cookie de session (`ADMIN` ou `MEMBER`, aucun filtre par projet) ou jeton Bearer dont les opérations incluent `cockpit.read`. Un jeton sans cette opération reçoit **403**. Pas de montant, pas de KPI financier, pas de description de tâche.

Chaque section réutilise le code existant, sans règle dupliquée :

| Section | Source |
| --- | --- |
| `appointments` | `CalendarEvent` de type `MEETING` qui chevauche le jour civil, filtrés par `countTodayAppointments` (VTOS-4). Les visites terrain, points administratifs, relances et tâches n’y entrent pas. |
| `tasks` | Tâches `TODO` / `IN_PROGRESS` perso (assignées à l’utilisateur de la session), de priorité `HIGH` / `URGENT`, ou échues aujourd’hui ou avant (Paris). |
| `plane` | Tickets Plane actifs (`Ready for Agent`, `In Progress`, `In Review`) et PR liée (VTOS-12, `loadPlaneTicketsData`). |
| `github` | Résumé PR ouvertes et CI agrégée (VTOS-11, `summarizeGitHubHome`). |
| `siteAlerts` | Alertes dérivées de « État des sites » (VTOS-6, `buildWebsitePortfolio`) : `no_status` (URL ou projet sans statut dérivable) et `live_without_maintenance` (site en ligne sans contrat de maintenance actif). |
| `sites` | Compteurs monitoring HTTP/SSL (VTOS-14) pour les sites `IN_DEVELOPMENT` / `LIVE` / `MAINTENANCE` du périmètre qui ont une URL : `total`, `up`, `down`, `unknown`, `alerts` (`total`, `down`, `ssl`). Lecture base seule, aucune sonde pendant la requête. Préprod / preview inclus (pas de go-live inventé). |
| `storage` | Espace disque du **hôte** qui exécute Next.js (`fs.statfs` du répertoire de travail) : `freeGiB`, `totalGiB`, `usedRatio`, ou `null` si indisponible. Ce n’est pas une métrique VPS distante ni un inventaire stockage clients. |
| `host` | RAM et charge CPU 1 min du même hôte (`os.freemem` / `totalmem`, `os.loadavg`) : `{ memory, load }`, chaque sous-champ nullable. Aucun secret, aucune sonde distante. |

Réponse `data` :

| Champ | Sens |
| --- | --- |
| `generatedAt`, `civilDate`, `timezone` | Instant ISO, jour `YYYY-MM-DD` à Paris, `Europe/Paris` |
| `appointments` | `count` (tous les rendez-vous du jour) et `items` (10 au plus, triés par début) : `id`, `title`, `startsAt`, `endsAt`, `allDay`, `company`, `project` |
| `tasks` | `total` et `items` (8 au plus) triés retard, aujourd’hui, à venir, sans échéance, puis priorité : `id`, `title`, `status`, `priority`, `dueAt`, `timing`, `mine`, `project` |
| `plane` | `state` (`ok`, `unconfigured`, `error`), `total`, `items` (8 au plus : `key`, `title`, `url`, `status`, `priority`, `pullRequest`, `project`), `warning` |
| `github` | `status` (`ok`, `unconfigured`, `error`, `empty`), `repositoryCount`, `failedRepositoryCount`, `openPullRequests`, `ci` (`success`, `failure`, `pending`, `none`, `unknown`) |
| `siteAlerts` | `total` et `items` (10 au plus) : `companyId`, `companyName`, `kind`, `message`, `project` |
| `sites` | `total`, `up`, `down`, `unknown`, `alerts` (`total`, `down`, `ssl`) |
| `storage` | `{ freeGiB, totalGiB, usedRatio }` ou `null` |
| `host` | `memory` : `{ freeGiB, totalGiB, usedRatio }` ou `null` ; `load` : `{ load1, cores, loadRatio }` ou `null` |

`mine` n’est vrai que pour une session. Un jeton n’a pas d’utilisateur : il ne voit pas de tâche « perso ».

Plane et GitHub sont des services externes (délai de 6 s). S’ils sont absents ou en erreur, la section le dit (`state` / `status`) et le reste de la réponse reste valable. Le message d’erreur du fournisseur n’est jamais renvoyé.

Périmètre d’un jeton : seuls les projets de sa liste comptent. Rendez-vous et tâches sont filtrés par `projectId` (un rendez-vous sans projet est exclu). Les tickets Plane ne sont gardés que s’ils sont liés à un projet autorisé. Le résumé GitHub ne porte que sur les dépôts de ces projets. Les alertes sites ne portent que sur les sites dont le projet est autorisé. Une liste vide ne renvoie rien.

## Exemple fictif

« Ajoute cette tâche au projet Unica. »

1. Chercher, sans écrire.

`GET /api/v1/projects/search?q=Unica`

```json
{
  "ok": true,
  "data": {
    "query": "Unica",
    "status": "ambiguous",
    "selectionRequired": true,
    "projects": [
      {
        "id": "proj_vos_api_maintenance",
        "name": "Maintenance Unica",
        "company": { "id": "co_vos_api_unica", "name": "Unica Fictif" }
      },
      {
        "id": "proj_vos_api_vitrine",
        "name": "Vitrine Unica",
        "company": { "id": "co_vos_api_unica", "name": "Unica Fictif" }
      }
    ]
  }
}
```

Le client montre les deux candidats et attend le choix. Ici, « Vitrine Unica ».

2. Créer avec une clé d’idempotence.

`POST /api/v1/projects/proj_vos_api_vitrine/tasks`

```json
{
  "title": "Préparer le point fictif",
  "requestId": "7de6bd7f8ea1491cb0d736bd6a385b62",
  "priority": "URGENT",
  "dueAt": "2026-12-02T22:59:59.999Z"
}
```

```json
{
  "ok": true,
  "data": {
    "taskId": "task_…",
    "projectId": "proj_vos_api_vitrine",
    "companyId": "co_vos_api_unica"
  }
}
```

3. Rejouer la même requête renvoie le même `taskId`. Changer le titre avec la même clé renvoie **409**.

Pour un jeton, la recherche ne renvoie que les projets autorisés. « Aujourd’hui » limite les projets actifs et le compteur de rendez-vous à ce périmètre. Un rendez-vous sans projet ne compte pas. Une visite terrain ne compte pas.

## Vérifications exécutées

Base fictive `vos_api_v1_test` sur le socket `/home/marius/versatech-sprint/pgsocket`, port 55439, utilisateur `marius`. Treize migrations, dont `20261203223000_api_access_token`, appliquée seulement à cette base. Aucune base `vos04_test`, `vos_mobile_nav_test` ou de production n’a été utilisée.

Les tests de service couvrent : appel sans identité (401), acteur sans rôle opérateur (403) sans écriture, recherche ambiguë, recherche limitée au périmètre du jeton, requête trop courte, rejeu et conflit de clé, création concurrente, note isolée, journée vide, bascule au minuit de Paris, et le cycle émission / expiration / révocation du jeton.

| Commande | Résultat |
| --- | --- |
| `npm run typecheck` | passe |
| `npm run lint` | passe |
| `npm test` | passe, **567/567** |

Le 3 décembre 2026, `scripts/vos-api-http-pilot.ts` a appelé `http://127.0.0.1:3102` sur `vos_api_v1_test`. Résultats HTTP : 401 sans identité, 401 jeton inconnu, mal formé, expiré, révoqué, et 401 si un Bearer invalide accompagne un cookie valable. 403 si l’opération ou le projet est hors périmètre. Le jeton autorisé a reçu une recherche unique, une création de tâche, le même `taskId` au rejeu (une tâche, un journal d’intégration), un 409 au changement de contenu, une note isolée, et un « Aujourd’hui » du 3 décembre 2026 avec un seul rendez-vous et le seul projet autorisé. Le cookie administrateur, sans Bearer, voit les deux projets fictifs.

Aucun secret n’est consigné ici. Aucun push.
