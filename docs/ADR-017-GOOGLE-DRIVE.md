# ADR-017 — Google Drive : dossier lié à un Project / Company (lecture seule)

Statut : proposé — demande de Marius (2026-12-04) : alimenter le cockpit avec les bonnes données, dossier par dossier. Ticket Plane : à créer (voir « Tickets d'implémentation »). Remplace la ligne « Plus tard : sélecteur/connexion Drive » de `docs/07-INTEGRATIONS.md`.

Cet ADR ne change aucun code ni schéma. Il fixe l'architecture et le périmètre avant d'écrire l'OAuth Drive. Il s'appuie sur ADR-004 (Company unique), ADR-005 (Google Calendar), ADR-007 (documents par liens d'abord), ADR-015 (jetons `/api/v1`).

## Contexte

- Le seul OAuth Google existant est **Calendar** : scopes `openid`, `email`, `calendar.events` (`src/lib/integrations/google/config.ts`), modèle `GoogleCalendarConnection` (une connexion par utilisateur, jetons chiffrés AES-256-GCM, `src/lib/integrations/google/crypto.ts`), routes `/api/integrations/google/oauth/{start,callback}`.
- Les fichiers d'un client vivent déjà dans Google Drive (devis, contrats, livrables). Aujourd'hui, `Document.url` (ADR-007) n'en garde qu'un lien saisi à la main, fichier par fichier.
- Besoin : rattacher **un dossier Drive** à un Project ou à une Company, et voir dans le cockpit ce qui s'y trouve, sans ressaisie et sans copier les fichiers.

## Décision

### 1. Principes

1. **Drive reste la source de vérité des fichiers.** Postgres ne contient ni fichier, ni contenu, ni liste de fichiers persistée. Il ne garde que **la référence du dossier** (identifiant Drive) et son mapping vers une Company / un Project.
2. **Lecture seule, garantie par le scope OAuth** et pas seulement par le code : le jeton émis par Google ne permet techniquement aucune écriture.
3. **Lien + lecture à la demande**, pas de synchronisation (voir § 5).
4. **Le CRM reste vrai sans Drive.** Drive indisponible, déconnecté ou refusé : l'écran le dit explicitement (« Drive indisponible »), ne montre rien d'inventé, et le reste du projet fonctionne (même règle que GitHub, ADR-006, et Calendar, ADR-005).
5. **Aucun mélange avec les KPI métier.** Les données Drive sont affichées avec leur provenance (« Source : Google Drive, relevé à HH:mm Europe/Paris ») et n'entrent dans aucun calcul de CA, MRR, étape ou KPI.

### 2. Scopes OAuth

| Scope | Décision |
| --- | --- |
| `https://www.googleapis.com/auth/drive.metadata.readonly` | **Retenu pour la v1.** Lecture des métadonnées (nom, type MIME, dates, lien `webViewLink`, parents, miniature) : suffisant pour lister un dossier et afficher « derniers fichiers modifiés ». Aucun accès au contenu. |
| `openid`, `email` | Identifier le compte Google connecté (affichage dans Paramètres, détection de changement de compte). |
| `https://www.googleapis.com/auth/drive.readonly` | **Écarté en v1.** Donne le contenu de tous les fichiers du Drive. À n'envisager que dans un ADR ultérieur si on lit le contenu (ex. extraire un tableau Google Sheets). |
| `https://www.googleapis.com/auth/drive.file` | **Écarté.** Scope le plus étroit, mais il ne couvre que les fichiers que l'application a créés ou que l'utilisateur a ouverts via le Google Picker ; il ne garantit pas le listage des enfants d'un dossier choisi et impose un Picker côté navigateur. |
| `drive` (complet), `drive.appdata`, `drive.readonly` + écriture | **Interdits.** |

Règles :

- **Autorisation distincte de Calendar.** Une connexion Drive a son propre consentement, sa propre table et sa propre révocation. On n'élargit pas les scopes de `GoogleCalendarConnection` : un utilisateur Calendar existant ne voit aucun changement, et déconnecter Drive ne coupe pas Calendar. Même `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` ; nouvelle variable `GOOGLE_DRIVE_REDIRECT_URI` (ex. `http://localhost:3000/api/integrations/google-drive/oauth/callback`), routes `/api/integrations/google-drive/oauth/{start,callback}`.
- `access_type=offline`, `prompt=consent` pour obtenir le refresh token ; `include_granted_scopes=false` (pas de cumul silencieux avec Calendar).
- Activer l'API Google Drive dans le projet Google Cloud existant.
- **À vérifier dans la console Google avant l'implémentation** (dépend de la politique Google, pas du dépôt) : `drive.metadata.readonly` est classé *restricted*. Pour un usage interne mono-utilisateur, il faut le type d'utilisateur « Interne » (Google Workspace) ou une application en production avec Marius comme utilisateur ; une application restée en mode « Testing » voit ses refresh tokens **expirer au bout de 7 jours**. Le choix à faire est tracé dans le ticket OAuth.

### 3. Sécurité

- **Jetons** : chiffrés côté serveur avec le même module `crypto.ts` (AES-256-GCM, clé serveur), jamais renvoyés au navigateur, jamais dans un log, une URL, un `ActivityLog` ou une réponse d'action. Code `server-only`.
- **Pas de Google Picker** ni de jeton côté navigateur : tout appel Drive part du serveur. Le choix du dossier se fait en collant l'URL ou l'identifiant ; le serveur le valide (§ 4).
- **State OAuth** : réutiliser la signature existante, en y ajoutant un **objet (purpose) `drive`** pour qu'un `state` Calendar ne soit jamais accepté par le callback Drive et inversement. Cookie `vt_google_drive_oauth_state`, TTL 10 min, comme Calendar.
- **Acteur** : lier / délier / connecter / déconnecter exigent `requireActor()` et écrivent dans `ActivityLog` (identifiant du dossier, cible, jamais de nom de fichier ni de jeton). Seule la lecture d'un dossier déjà lié est une opération de lecture simple.
- **Qui lit Drive** : le jeton de l'utilisateur qui a créé le lien (`DriveFolderLink.connectionId`). VersaTech OS est un outil à administrateur unique (ADR-013) ; si d'autres utilisateurs arrivent, un utilisateur sans accès Drive au dossier ne doit pas voir de contenu via le jeton d'un autre : cas à re-décider à ce moment-là, pas en v1.
- **Pas d'exposition via `/api/v1`** ni les jetons ADR-015 en v1 : le widget bureau (ADR-016) et les clients externes ne reçoivent aucune donnée Drive.
- **Données non fiables** : noms de fichiers et dossiers sont du texte arbitraire ; échappés par React, jamais interprétés. Les liens affichés sont `webViewLink` / `webContentLink` uniquement si l'hôte est `drive.google.com` ou `docs.google.com` (HTTPS) ; ouverture avec `target="_blank" rel="noopener noreferrer"`.
- **Appels Drive** : timeout 10 s, retry limité avec backoff sur 429/5xx, aucun retry sur 401/403/404, taille de page bornée (≤ 50), champs demandés explicitement (`fields=`), `supportsAllDrives=true`. Erreur → statut visible, pas de 500 en cascade.
- **Déconnexion** : révocation du jeton chez Google, suppression des jetons chiffrés en base. Les liens de dossiers sont **conservés** avec le statut `DISCONNECTED` (la décision de mapping n'est pas détruite), et reprennent à la reconnexion.
- **Pas de secret dans le dépôt** : `.env.example` documente les noms de variables seulement.

### 4. Mapping dossier ↔ Project / Company

Nouveau modèle (migration Prisma ; aucun `db push`), une ligne = un lien dossier :

| Champ | Rôle |
| --- | --- |
| `id` | clé |
| `companyId` ou `projectId` | **exactement un des deux** (contrainte `CHECK`, même schéma que `ProjectNote`), `onDelete: Restrict` vers Company (ADR-012), `Cascade` vers Project (le lien n'a pas de valeur sans le projet ; le dossier Drive, lui, n'est jamais touché) |
| `connectionId` | connexion Drive (`GoogleDriveConnection`) utilisée pour lire |
| `driveFolderId` | identifiant du dossier Drive (la référence, pas un fichier) |
| `folderName` | libellé affiché, **cache non autoritaire**, rafraîchi à chaque lecture réussie |
| `webViewLink` | lien d'ouverture du dossier, rafraîchi de même |
| `status` | `OK`, `NOT_FOUND`, `FORBIDDEN`, `DISCONNECTED` (dernier résultat connu) |
| `lastCheckedAt` | horodatage du dernier contrôle |
| `linkedById`, `createdAt`, `updatedAt` | traçabilité |

Règles :

- **Un seul dossier par Project et un seul par Company en v1** (unicité partielle sur `projectId` et sur `companyId`). Un même dossier Drive peut être lié à plusieurs cibles.
- **Pas de table de fichiers.** Aucun `DriveFile` ni copie des noms, tailles ou contenus.
- **Company seule vs Project** : un Project affiche son dossier ; s'il n'en a pas mais que sa Company en a un, l'écran propose le dossier de la Company, étiqueté « dossier du client ». Pas d'héritage silencieux dans les données.
- **Validation à la création du lien** : le serveur extrait l'identifiant d'une URL `https://drive.google.com/drive/folders/<id>` (ou d'un identifiant brut), appelle `files.get` (`id,name,mimeType,webViewLink,capabilities`) et refuse si `mimeType` n'est pas `application/vnd.google-apps.folder` ou si le dossier n'est pas accessible avec la connexion. Les raccourcis Drive ne sont pas suivis.
- **Dossier supprimé, déplacé hors d'accès ou partage retiré** : statut `NOT_FOUND` / `FORBIDDEN` affiché ; le lien n'est jamais supprimé automatiquement, seul un humain le délie.
- **Relation avec `Document` (ADR-007)** : `Document.url` reste la façon de référencer un livrable précis (devis, contrat) et reste manuel. Le dossier Drive ne crée aucune ligne `Document`. « Promouvoir un fichier Drive en Document » (un simple lien) est hors scope v1.

### 5. Synchronisation ou lien : décision

| Option | Décision |
| --- | --- |
| **A. Lien + lecture à la demande** (lister le dossier quand l'écran est consulté, cache court en mémoire serveur ≤ 5 min, bouton « Actualiser ») | **Retenue.** Aucune copie, aucune dérive, aucun job, un échec Drive ne casse rien. |
| B. Synchronisation périodique des métadonnées vers Postgres | Écartée : crée une copie qui peut diverger, impose jobs et journal de sync, contraire au principe « Drive = vérité ». |
| C. Notifications Drive (`changes.watch`, webhooks) | Écartée en v1 : endpoint public signé, canaux à renouveler, aucun besoin au volume d'un utilisateur. À rouvrir si la latence devient un vrai sujet. |

Détail de la lecture : enfants directs du dossier (`'<id>' in parents and trashed = false`), tri `modifiedTime desc`, 50 maximum, sans récursion. Cache : mémoire serveur / cache Next uniquement, jamais Postgres. Les compteurs affichés sont « N éléments affichés » ; **pas de comptage récursif** (coûteux et trompeur).

### 6. UI

- **Paramètres → Intégrations → Google Drive** : bouton Connecter / Déconnecter, compte Google connecté, scope accordé (« lecture des métadonnées »), état de la connexion et date du dernier contrôle. Même style que la carte Google Calendar.
- **Page Project** et **page Company** : carte « Dossier Drive » :
  - sans lien : champ « Coller l'URL du dossier Drive » + bouton Lier ;
  - avec lien : nom du dossier, lien « Ouvrir dans Drive », liste des fichiers récents (nom, type, modifié le, lien), mention de provenance et heure, bouton Actualiser, action Délier (confirmation, via une action serveur, pas `window.confirm` seul) ;
  - états explicites : Drive non connecté (lien vers Paramètres), dossier introuvable, accès refusé, Drive indisponible.
- **Cockpit / accueil** : hors v1 strict. Le cockpit gagne d'abord la carte projet ; une ligne « dernier fichier modifié » sur l'accueil est un ticket ultérieur, après usage réel.
- Libellés et dates en français, `Europe/Paris` via `src/lib/dates.ts`.

### 7. Hors scope (v1)

Écriture de toute nature (création, upload, déplacement, renommage, suppression, partage, permissions) ; copie de fichiers ou de contenu dans Postgres ; indexation ou lecture du contenu (Docs, Sheets, PDF) ; scope `drive.readonly` ou `drive` ; Google Picker et jeton côté navigateur ; synchronisation périodique, `changes.watch`, webhooks ; comptage récursif et arborescence complète ; création automatique d'un dossier par projet ; compte de service ou délégation à l'échelle du domaine ; plusieurs utilisateurs avec des droits Drive différents ; exposition via `/api/v1`, widgets ou jetons ADR-015 ; création automatique de `Document` ; IA (VersaTech AI reste retirée).

## Conséquences

- Un nouveau modèle de connexion (`GoogleDriveConnection`, calqué sur `GoogleCalendarConnection`) et un modèle de lien (`DriveFolderLink`) : deux migrations additives, aucune modification de `Document`.
- Un module `src/lib/integrations/google-drive/` (config, oauth, client) et un service métier `src/lib/services/drive/`, sur le même schéma que Calendar : UI → service → client Drive ; Prisma côté serveur seulement.
- `docs/07-INTEGRATIONS.md` renvoie vers cet ADR ; `docs/08-SECURITY.md` et le runbook de `docs/13-DEPLOYMENT-OPERATIONS.md` sont à compléter au ticket sécurité/exploitation.
- Risque principal : classification *restricted* du scope et expiration des refresh tokens en mode Testing ; traité par le ticket 1 avant tout code.

## Tickets d'implémentation

Ordre conseillé : 1 → 2 → 3 → 4 → 5 ; 6 se prépare en parallèle de 1. Chaque ticket est une PR distincte, avec lint, typecheck et tests. La création dans Plane est à faire par Marius ou un agent avec accès Plane : l'ADR ne présume pas des identifiants.

1. **Drive — OAuth et connexion**
   Variables `GOOGLE_DRIVE_REDIRECT_URI`, scope `drive.metadata.readonly`, `GoogleDriveConnection` (migration), routes `/api/integrations/google-drive/oauth/{start,callback}`, `state` avec purpose, chiffrement des jetons (réutilise `crypto.ts`), refresh du jeton, déconnexion avec révocation, carte Paramètres → Intégrations. Tests : state, chiffrement, refus de scope inattendu. Prérequis : décision écran de consentement Google (Interne / production, expiration 7 jours en Testing) tracée dans le ticket.
2. **Drive — client lecture seule et service**
   `files.get` / `files.list` avec `fields` explicites, `supportsAllDrives`, timeout, retry limité, mapping d'erreurs vers `OK / NOT_FOUND / FORBIDDEN / DISCONNECTED`, cache mémoire ≤ 5 min, parsing d'URL/ID de dossier, validation `application/vnd.google-apps.folder`. Tests unitaires avec client Drive simulé ; aucun appel réseau en test.
3. **Drive — mapping Company / Project**
   Modèle `DriveFolderLink` (migration, `CHECK` exactement une cible, unicité par cible), service `linkDriveFolder` / `unlinkDriveFolder` / `getLinkedFolder`, `requireActor()` + `ActivityLog`, règle « dossier de la Company proposé au Project ». Tests de service, dont refus d'un lien sans cible ou avec deux cibles.
4. **Drive — UI carte « Dossier Drive » (Project et Company)**
   Carte avec état vide / lié / erreurs, lister les fichiers récents, provenance et heure, Actualiser, Délier, liens validés par hôte. Tests de composants ou de rendu pour chaque état.
5. **Drive — présence dans le cockpit**
   Résumé par dossier (fichiers récents) sur la vue projet du cockpit, avec provenance, sans KPI ni montant ; éventuelle ligne « dernier fichier modifié » sur l'accueil si l'usage le justifie. Reste hors `/api/v1`.
6. **Drive — sécurité, documentation, exploitation**
   Mise à jour de `07-INTEGRATIONS.md`, `08-SECURITY.md`, `13-DEPLOYMENT-OPERATIONS.md` (variables, configuration Google Cloud, révocation, rotation), `.env.example`, test de non-régression « aucun jeton ni nom de fichier dans les logs / `ActivityLog` ».
7. **(Plus tard, après usage) Navigateur de dossiers dans l'application**
   Choisir un dossier en parcourant Drive côté serveur plutôt qu'en collant l'URL. Nouvel ADR si cela réclame un autre scope, du contenu ou de la synchronisation.
