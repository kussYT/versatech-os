VERSATECH OS — ARCHITECTURE DECISION RECORDS

ADR-001 — MONOLITHE NEXT.JS
Décision : monolithe modulaire.
Raison : produit interne solo, vitesse, simplicité.
Statut : accepté.

ADR-002 — POSTGRESQL
Décision : PostgreSQL comme base relationnelle.
Raison : relations CRM/projets solides, analytics, maturité.
Statut : accepté.

ADR-003 — PRISMA
Décision : Prisma ORM.
Raison : typage TypeScript, migrations, expérience déjà connue.
Statut : accepté.

ADR-004 — COMPANY UNIQUE
Décision : Prospect et Client ne sont pas deux tables.
Raison : continuité de l'historique et absence de duplication.
Statut : accepté.

ADR-005 — CALENDRIER INTERNE SOURCE DE VÉRITÉ
Décision : CalendarEvent interne ; fournisseurs externes synchronisés.
Raison : ne pas rendre le métier dépendant de Google.
Précision V2.3 : Google est SoT pour les événements **importés** ; les RDV CRM (MEETING) restent pilotés dans VersaTech OS, avec push Google optionnel.
Statut : accepté.

ADR-006 — GITHUB READ-ONLY FIRST
Décision : lecture GitHub d'abord.
Raison : valeur élevée, risque faible, pas besoin d'écrire dans les repos.
Statut : accepté.

ADR-007 — DOCUMENTS PAR LIENS D'ABORD
Décision : stocker références/URLs avant gestionnaire de fichiers complet.
Raison : réduire scope.
Statut : accepté.

ADR-008 — IA APRÈS DONNÉES STRUCTURÉES
Décision : IA après CRM/projets/analytics.
Raison : qualité et utilité des réponses.
Statut : accepté.

ADR-009 — DARK FIRST
Décision : design dark bleu nuit comme identité principale.
Raison : direction artistique VersaTech OS validée.
Statut : accepté.

ADR-010 — WSL POUR DEV
Décision : environnement Linux WSL lorsque autorisé par le poste.
Raison : environnement Node/Git cohérent et permissions plus prévisibles.
Statut : accepté.

ADR-011 — PRISMA ORM 7
Décision : utiliser Prisma ORM 7 tel qu'installé, pas la configuration Prisma 6.
Conséquences :
- `prisma.config.ts` porte l'URL de connexion ; `schema.prisma` ne déclare plus `url = env("DATABASE_URL")`.
- Le client est généré avec `provider = "prisma-client"` vers `src/generated/prisma` (dossier gitignoré).
- L'accès PostgreSQL applicatif passe par `@prisma/adapter-pg` + `pg`. Le singleton `src/lib/db/prisma.ts` est serveur uniquement.
- Le seed n'est plus déclenché par `migrate dev` ; il s'exécute uniquement via `prisma db seed`.
- `prisma.config.ts` retombe sur l'URL illustrative de `.env.example` seulement pour `validate` / `generate`, sans ouvrir de connexion. Le client applicatif et le seed refusent cette URL.
Statut : accepté.

ADR-012 — MONTANTS DECIMAL ET SUPPRESSIONS RESTREINTES
Décision : montants en `Decimal(12, 2)` (euros, centimes). Pas de `Float`.
Les relations commerciales utilisent `onDelete: Restrict` vers Company / Opportunity / User pour empêcher une suppression de Company d'effacer l'historique. Les clés optionnelles (contact, projet lié, etc.) utilisent `SetNull`.
Statut : accepté.

ADR-013 — AUTH CREDENTIALS INTERNES + SESSION JWT
Décision : login e-mail / mot de passe interne, session JWT signée avec `jose`, hash scrypt via `node:crypto`. Pas d'Auth.js en V1, pas d'inscription publique, pas de multi-tenant.
Raisons :
- outil interne, administrateur unique (product spec) ;
- Auth.js n'apporte pas d'OAuth/SSO utile ici ; Credentials + JWT reviendrait au même socle ;
- Next.js 16 documente `jose` pour les sessions stateless et remplace `middleware` par `proxy.ts` (runtime Node) ;
- une seule dépendance d'auth (`jose`) ; le hash reste dans la stdlib.
Conséquences :
- `User.passwordHash` additif et nullable ;
- `AUTH_SECRET` obligatoire pour signer le cookie `vt_os_session` ;
- `getActorUser()` lit la session, plus de création automatique `os@versatech.example` ;
- les Server Actions refusent les mutations sans acteur via `requireActor()`.
Statut : accepté.

ADR-014 — VERSATECH AI : TOOLS CONTRÔLÉS, PAS DE PRISMA AGENT
Décision : l'assistant VersaTech AI n'accède jamais à Prisma ni aux Server Actions UI. Il passe uniquement par des tools contrôlés qui appellent les mêmes services métier que l'interface. Détail : `docs/ADR-014-VERSATECH-AI-ARCHITECTURE.md`.
Raisons :
- ADR-008 (IA après données structurées) et BR-015 (l'IA ne valide pas seule un paiement, une suppression, un changement critique ou un envoi externe) ;
- aujourd'hui les écritures sont couplées FormData / Server Actions / `window.confirm` navigateur ;
- PostgreSQL reste la vérité CRM ; la mémoire d'agent n'en est pas une copie.
Conséquences :
- flux UI → services → Prisma ; flux IA → tools → services → Prisma ;
- services en objets TypeScript/Zod, jamais FormData ; Prisma reste `server-only` ;
- classes READ / WRITE / CRITICAL ; CRITICAL = confirmation serveur explicite, jamais en chaîne autonome ;
- WRITE par id persisté, plafond d'actions (défaut 3), abort au premier échec, plan visible avant une série de mutations ;
- pas d'API Mastra catch-all ; future `/api/ai/chat` authentifiée ; `/api/ai` hors `isPublicPath()` ;
- ne pas lancer `mastra init` / squelette `src/mastra/` / LibSQL en production ;
- inférence par défaut : Ollama local (loopback `/v1` via `OpenAICompatibleConfig` Mastra), sans clé API, sans fallback payant automatique.
Statut : accepté (architecture figée) — **surface produit retirée en V2.3** (pas de `/api/ai`, panel, ni Ollama câblé). Ne pas réintroduire sans phase explicite.

ADR-015 — JETON D'ACCÈS POUR LE CONTRAT /api/v1
Décision : un client externe s'authentifie avec un jeton Bearer opaque, révocable et expirant (90 jours maximum). Le serveur ne conserve que l'empreinte SHA-256. Le périmètre est une liste explicite d'opérations et de projets. La session cookie du navigateur reste inchangée. Un Bearer invalide refuse l'appel, sans repli sur le cookie. Les écritures sont attribuées à l'intégration dans `ActivityLog`, pas à un utilisateur. Détail : `docs/ADR-015-API-ACCESS-TOKEN.md`.
Statut : accepté pour le pilote local.

ADR-016 — WIDGETS BUREAU WINDOWS (WIDGET BOARD)
Décision : cible Windows (Marius, 2026-12-04). Provider Widget Board (Windows App SDK, MSIX, Adaptive Cards) qui lit `GET /api/v1/today` avec un jeton ADR-015 limité à `today.read`, stocké dans le Credential Manager Windows (rotation manuelle, ≤ 90 jours, objectif 60). Formats Compact / Moyen / Large, deep links HTTPS vers Versatech OS, repli PWA si le Widget Board est trop limité. Lecture seule en v1. Détail : `docs/ADR-016-DESKTOP-WIDGETS.md`.
Statut : proposé. VTOS-17 a livré le repli PWA (`/widget`, source `GET /api/v1/cockpit`, jeton `cockpit.read` pour le futur provider natif) et la logique partagée testée ; le spike Widget Board reste à exécuter sur Windows (`apps/desktop-widgets/SPIKE.md`). Addendum 2 (W-5) : fenêtre native WPF + WebView2 sur le bureau (page `/widget/host`, jeton lu par le code natif dans le Credential Manager, jamais par la page), écrite et compilée sous Linux, **non validée sur Windows**.

ADR-017 — GOOGLE DRIVE : DOSSIER LIÉ À UN PROJECT / COMPANY, LECTURE SEULE
Décision : un dossier Drive se lie à un Project ou à une Company (un dossier par cible en v1) ; Drive reste la source de vérité des fichiers, Postgres ne garde que l'identifiant du dossier (aucune copie de fichier, de contenu ni de liste). Connexion OAuth Drive distincte de Calendar, scope unique `drive.metadata.readonly` (lecture des métadonnées ; `drive.readonly`, `drive.file` et `drive` écartés), jetons chiffrés côté serveur, pas de Google Picker. Lien + lecture à la demande avec cache mémoire court ; pas de synchronisation périodique ni de webhooks. Hors `/api/v1`. Détail et liste de tickets : `docs/ADR-017-GOOGLE-DRIVE.md`.
Statut : proposé. Aucune implémentation dans ce lot ; à vérifier avant le ticket OAuth : type d'écran de consentement Google (scope *restricted*, refresh tokens expirant à 7 jours en mode Testing).

AJOUT D'ADR
Créer un ADR lorsqu'une décision est coûteuse à inverser : auth, hébergement, stockage, architecture d'intégration, permissions, etc.
