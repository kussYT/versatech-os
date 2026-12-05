# ADR-016 — Widgets bureau Windows (Widget Board)

Statut : proposé — décision de cible OS prise par Marius le 2026-12-04 (**Windows**) ; cible produit confirmée le même jour : **widget bureau natif + visuel glass + démarrage automatique** (voir « Mise à jour glass et démarrage »). Ticket : Plane VTOS-16. Implémentation : VTOS-17 (voir « Mise à jour VTOS-17 » en fin de document).

Cet ADR ne change aucun code. Il fixe l'architecture et le périmètre avant d'écrire le widget. Il s'appuie sur ADR-015 (jeton `ApiAccessToken`) et `docs/VOS-API-V1.md` (contrat HTTP).

## Contexte

Marius veut voir « Aujourd'hui » (rendez-vous du jour, projets actifs, prochaine action) sans ouvrir le navigateur, puis ouvrir Versatech OS d'un clic sur le bon écran.

Ce qui existe déjà :

- `GET /api/v1/today` (lecture seule, jour civil `Europe/Paris`, aucun montant ni KPI financier) ;
- `GET /api/v1/projects/search?q=` ;
- un jeton Bearer `vos_…` : empreinte SHA-256 seule en base, expiration obligatoire ≤ 90 jours, révocable, périmètre = opérations + liste de projets (ADR-015) ;
- les routes web `/`, `/projets/[id]`, `/taches`, `/tournee`, `/calendrier`, `/relances`. Le proxy sait déjà renvoyer vers `/connexion?from=<chemin>` puis rediriger après connexion (`safeRedirectPath`).

Ce qui n'existe pas : endpoint de rotation de jeton, endpoint de santé dédié, client desktop, publication d'application sur Windows.

## Décision

### 1. Surface cible : Windows Widget Board, avec repli PWA

- **Cible principale** : un *widget provider* pour le Widget Board de Windows 11 (Windows App SDK), livré dans un paquet MSIX. Le provider est un petit processus natif (C# / WinRT, .NET) qui appelle `/api/v1/today` et pousse une carte **Adaptive Card** au Widget Board.
- **WebView2 n'est pas la surface du widget.** Le Widget Board n'affiche que des Adaptive Cards ; il n'héberge pas de page web arbitraire. WebView2 n'est pertinent que pour une fenêtre compagnon facultative (voir « Hors scope »). Ne pas promettre de widget HTML dans le Widget Board.
- **Repli si le Widget Board est trop limité** (carte trop pauvre, distribution impossible, restrictions de la région, pas de package identity possible) : une **PWA installée** (« Versatech OS — Aujourd'hui ») sur une route dédiée, ouverte dans une petite fenêtre. Elle réutilise la session cookie du navigateur, donc **aucun jeton Bearer à stocker**. Moins « widget », mais zéro secret côté poste. La décision de basculer se prend sur le résultat du spike de VTOS-17 (critères plus bas).

Points à confirmer pendant le spike VTOS-17, parce qu'ils dépendent de la version de Windows et de la politique de Microsoft et non du dépôt : exigences exactes d'identité de paquet (package identity), disponibilité des widgets tiers selon la région (EEE inclus) et la version de Windows 11, comportement de l'ouverture d'URL depuis une carte.

### 2. Stockage sécurisé du jeton

- Le jeton `ApiAccessToken` est stocké dans le **Windows Credential Manager** (API `CredWrite` / `CredRead` / `CredDelete`, ou une bibliothèque mince qui les enveloppe), cible `VersatechOS/ApiAccessToken`, persistance `CRED_PERSIST_LOCAL_MACHINE` (propre au compte Windows de l'utilisateur, non itinérante).
- Jamais dans : fichier de configuration, registre, variable d'environnement, `appsettings`, Git, journal, carte Adaptive Card, URL, ligne de commande. Jamais écrit dans `ActivityLog` ni en clair dans un log du provider.
- **Provisionnement** : un `ADMIN` émet le jeton (action `issueApiAccessToken` ; le secret est affiché une seule fois). Marius le colle dans un écran de configuration du provider, qui l'écrit dans le Credential Manager et efface le presse-papiers si possible. Aucune clé d'API distincte du jeton (ADR-015).
- **Périmètre minimal** : opérations `today.read` uniquement (lecture seule), plus la liste explicite des projets à afficher. Pas de `tasks.create`, `notes.create` ni `projects.search` pour ce widget. Une liste de projets vide n'affiche rien : il n'existe pas de jeton « tous les projets ».
- **Jeton dédié** au widget (une intégration par poste), pour pouvoir révoquer sans casser Codex/ChatGPT ou un autre client.
- **Rotation ≤ 90 jours** :
  - expiration du jeton = 90 jours au plus (règle serveur, ADR-015) ; le widget vise **60 jours** à l'émission pour garder de la marge ;
  - le provider connaît la date d'expiration saisie à la configuration, la garde à côté du jeton (champ commentaire de l'entrée ou valeur non secrète) et affiche un avertissement sur la carte à **J-14** ;
  - la rotation est **manuelle** : l'admin émet un nouveau jeton, Marius le colle (le Credential Manager est écrasé), l'ancien est révoqué ;
  - un **401** (inconnu, expiré, révoqué) arrête les appels, affiche « Reconnexion nécessaire » avec un lien vers les paramètres Versatech OS, et ne réessaie pas en boucle.
- **Poste perdu ou compromis** : révoquer le jeton côté serveur (`revokeApiAccessToken`, par identifiant de ligne). Le secret n'est plus valide immédiatement ; rien à supprimer sur le poste en urgence.
- **Cache local** : mémoire du provider seulement, pas de fichier. Si Windows tue le processus, le widget affiche « Aucune donnée » jusqu'au prochain appel réussi. Évite de laisser des noms de clients en clair sur disque.

Rotation automatique via une API (`POST /api/v1/token/rotate`) : **hors scope** ; elle demanderait un nouvel ADR (un jeton qui s'auto-émet change le modèle de menace de ADR-015, où seul un `ADMIN` émet).

### 3. Fréquence de rafraîchissement

Le provider est appelé par Windows ; il n'a pas à tourner en permanence.

| Situation | Comportement |
| --- | --- |
| Widget épinglé et visible (`Activate`) | Un appel immédiat si les données ont plus de 5 min, puis toutes les **15 min** |
| Widget masqué (`Deactivate`) | **Aucun appel** |
| Action « Actualiser » sur la carte | Un appel, limité à un par 30 s |
| Erreur réseau / 5xx | Backoff 1 → 2 → 5 → 15 min, sans effacer la dernière carte ; affichage « Données de HH:mm » |
| 401 | Arrêt ; carte « Reconnexion nécessaire » |
| 403 / 404 (projet retiré du périmètre ou supprimé) | Afficher l'état, ne pas boucler ; message « Périmètre du jeton à revoir » |

« Aujourd'hui » reste calculé par le serveur (`Europe/Paris`) : le client n'envoie ni date ni fuseau, et n'affiche pas d'heure calculée localement. L'heure « Données de HH:mm » est affichée en `Europe/Paris`.

### 4. Deep links Versatech OS

Les liens sont des URL HTTPS vers l'instance Versatech OS configurée (`VERSATECH_OS_BASE_URL`, valeur non secrète saisie dans la configuration du provider). Pas de schéma personnalisé `versatech-os://` en v1 : une URL HTTPS s'ouvre dans le navigateur par défaut et réutilise la session.

| Intention | Lien |
| --- | --- |
| Accueil / « Aujourd'hui » | `{base}/` |
| Projet | `{base}/projets/{projectId}` |
| Tâches | `{base}/taches` |
| Tournée | `{base}/tournee` |
| Calendrier | `{base}/calendrier` |
| Relances | `{base}/relances` |
| Paramètres (reconnexion, jeton) | `{base}/parametres` |

- Pas de session : le proxy redirige vers `/connexion?from=<chemin>` puis revient au bon écran. Le lien ne contient jamais de jeton, de session ni de donnée client autre que l'identifiant de projet déjà fourni par l'API.
- Le provider ouvre le lien depuis le gestionnaire d'action de la carte (`Action.Execute` → `OnActionInvoked` → ouverture d'URI), pas par un lien intégré à la carte, si le spike montre que `Action.OpenUrl` n'est pas pris en charge dans le Widget Board.
- Le projet cliqué vient de `activeProjects[].id` de la réponse. Le provider ne fabrique pas d'identifiant.

### 5. Formats Compact / Moyen / Large

Les trois formats correspondent aux tailles *small*, *medium*, *large* du Widget Board. Toutes les données viennent de `GET /api/v1/today` ; aucun montant, aucun KPI financier, aucune description.

| Format | Contenu | Clic |
| --- | --- | --- |
| **Compact** | Nombre de rendez-vous du jour (`appointments`) et, s'il existe, titre de la première prochaine action (priorité à `overdue`, puis `today`) | Ouvre `{base}/` |
| **Moyen** | Compact + jusqu'à **3** projets actifs : nom du projet, société, prochaine action et son `timing` (`overdue` / `today` / `upcoming` / `unscheduled`) | Ligne de projet : `/projets/{id}` ; en-tête : `/` |
| **Large** | Moyen avec jusqu'à **6** projets, plus l'heure des données, les raccourcis Tâches / Tournée / Calendrier, et l'action « Actualiser » | Comme Moyen + raccourcis |

États communs (même carte, texte différent) : **vide** (`empty: true` → « Rien de prévu aujourd'hui »), **hors ligne** (dernière carte + « Données de HH:mm »), **reconnexion** (401), **non configuré** (pas de jeton dans le Credential Manager → bouton de configuration). Une visite terrain n'est jamais comptée comme rendez-vous (règle serveur déjà appliquée par `today`) ; le widget ne recalcule rien.

Tri et sélection des projets affichés : l'ordre renvoyé par l'API fait foi ; le widget tronque, il ne reclasse pas.

### 6. Stack recommandée

| Brique | Choix | Raison |
| --- | --- | --- |
| Provider | C# / .NET + Windows App SDK (`Microsoft.Windows.Widgets.Providers`), COM out-of-proc | Voie documentée pour les widgets tiers |
| Paquet | MSIX, signé | Identité de paquet exigée par le Widget Board |
| Rendu | Adaptive Cards (JSON, gabarits + données), un gabarit par format et par état | Seul format accepté par le Widget Board |
| HTTP | `HttpClient` ; TLS vers l'instance Versatech OS ; en-tête `Authorization: Bearer` ; délai 10 s | Aucune dépendance exotique |
| Secret | Credential Manager (Win32 `Cred*`) | Décision section 2 |
| Journal local | Événements sans secret ni donnée client (codes, durées) | Diagnostic sans fuite |
| Repli | PWA sur une route dédiée, session cookie | Section 1 |

Aucun changement de schéma Prisma, aucune migration, aucun nouvel endpoint n'est requis par cet ADR pour la v1 : `today.read` et le jeton existent. Le code du widget vit dans un répertoire séparé du CRM Next.js (`desktop/widgets-windows/` proposé), sans import Prisma ni de code de `src/`. Le provider parle HTTP, rien d'autre.

## Livré en VTOS-17 (implémentation) vs hors scope

### Dans VTOS-17

1. **Spike de faisabilité** (court, en premier) : widget « Bonjour » installé sur un Windows 11 de test, validation de l'ouverture d'URL, de l'identité de paquet et de la distribution (sideload / signature) ; décision écrite Widget Board **ou** repli PWA.
2. Provider Widget Board avec les trois formats (Compact, Moyen, Large) et les états vide / hors ligne / reconnexion / non configuré.
3. Appel `GET /api/v1/today` avec jeton Bearer, rafraîchissement selon la section 3, gestion des 401 / 403 / 404 / 5xx.
4. Stockage du jeton dans le Credential Manager, écran de configuration (URL de base + jeton), avertissement J-14.
5. Deep links de la section 4.
6. Tests : gabarits Adaptive Card avec données fictives, client HTTP contre un faux serveur, aucun jeton dans les journaux. Procédure d'installation pour Marius (sideload MSIX, jeton de test sur base fictive `*_test`).
7. Documentation d'exploitation : émission du jeton (admin), rotation à 60 jours, révocation.
8. Si le repli PWA est retenu : route `Aujourd'hui` compacte réutilisant `loadDashboardHomeData`, manifeste, icône. Sans stockage de jeton.

### Hors scope de VTOS-17

- macOS, Linux, Android, iOS, widgets de bureau d'autres systèmes.
- Écriture depuis le widget (création de tâche, note, changement de statut) : lecture seule en v1.
- Rotation automatique du jeton, nouvel endpoint d'émission, OAuth, connexion utilisateur depuis le widget.
- Notifications push / toasts, widget temps réel (SSE, WebSocket).
- Montants, CA, MRR, KPI financiers sur le widget (le contrat `/api/v1` n'en renvoie pas).
- VersaTech AI, assistant, chat (retiré du produit ; voir `versatech-ai.mdc`).
- Publication sur le Microsoft Store, certificat de signature de production, déploiement d'entreprise (Intune).
- Fenêtre compagnon WebView2 (affichage riche) : à reconsidérer si les cartes Adaptive Card sont jugées insuffisantes ; ce serait un lot distinct.
- Modification de l'API `/api/v1` ou du schéma de données ; ajout de `/api/v1` à `isPublicPath()` (interdit).

## Conséquences

- Aucun secret n'est créé ni stocké par cet ADR. Le jeton reste celui d'ADR-015, avec un périmètre `today.read` seulement pour le widget.
- Le widget ne contient aucune règle métier : tout vient de `today`.
- Risque principal : les limites du Widget Board (cartes statiques, distribution, région) ; le spike VTOS-17 en est le garde-fou, avec la PWA comme issue sans refonte de l'API.
- Un jeton expiré fait disparaître le contenu du widget : l'avertissement J-14 et la procédure de rotation manuelle sont la mitigation en v1.

## Critères d'acceptation du spike (décision Widget Board vs PWA)

Le Widget Board est retenu si, sur un poste Windows 11 de test : le widget s'installe et s'épingle ; une carte Adaptive Card affiche des données de `today` fictives ; un clic ouvre `/projets/{id}` dans le navigateur ; le jeton est lu depuis le Credential Manager. Sinon, repli PWA, et le présent ADR est mis à jour (statut + section 1).

## Mise à jour VTOS-17 (implémentation partielle, 2026-12-04)

Le spike natif exige un poste Windows 11 (MSIX signé, Widget Board, identité de paquet). L'implémentation a été faite depuis une VM Linux, qui ne peut ni construire ni tester un MSIX. Décision de livraison :

- **Voie livrée : repli PWA.** Route `/widget` (session cookie, aucun jeton stocké), installable depuis Edge / Chrome, formats Compact / Moyen / Large, états vide / hors ligne / session expirée / accès refusé / erreur. Testée dans un navigateur sur Linux.
- **Voie native Widget Board : non livrée, non tranchée.** Le spike est documenté (`apps/desktop-widgets/SPIKE.md`) avec ses critères d'acceptation, à exécuter par Marius sur Windows. Le statut de cet ADR reste « proposé » tant que le spike n'a pas rendu sa décision.
- **Logique partagée en TypeScript** dans `apps/desktop-widgets/shared/` (client HTTP, états, politique de rafraîchissement, avertissement J-14, vue des trois formats, générateur d'Adaptive Cards), testée en CI. Le futur provider C# la porte ; des cartes d'exemple à données fictives sont versionnées dans `apps/desktop-widgets/cards/`.
- **Source de données : `GET /api/v1/cockpit`** (VTOS-15), pas `today`. Le cockpit contient la liste de tâches et les rendez-vous dont les formats ont besoin ; `today` ne fournit pas de liste de tâches. Les sections « projets actifs » de la section 5 deviennent « tâches » (avec leur projet) ; l'ordre du serveur fait toujours foi.
- **Opération de jeton : `cockpit.read`** au lieu de `today.read` (section 2). Limite connue : un jeton `cockpit.read` donne aussi accès aux sections Plane (titres et URL de tickets), GitHub et alertes sites de son périmètre ; le widget ne les affiche pas (Plane / GitHub : compteurs seulement, format Large) mais le jeton les permet. Mitigation : liste de projets minimale et rotation.
- Seule modification de l'application hors dossier du widget : `/widget` n'affiche pas le chrome de l'application (barre latérale, notifications), reste protégée par la session (hors `isPublicPath`), et son manifeste statique `public/widget/manifest.webmanifest` est exclu du proxy comme les autres fichiers statiques. Aucun changement de schéma, de migration ni d'endpoint.

## Mise à jour glass et démarrage (2026-12-04)

Marius confirme que la cible est un **widget natif sur le bureau Windows**, au visuel glass simple, lancé au démarrage ; la PWA ne reste qu'un repli et la base du visuel. Décisions de livraison (aucun changement de schéma, de migration, d'endpoint ni d'`isPublicPath`) :

- **Jetons glass communs** : `apps/desktop-widgets/design/glass-tokens.ts` alimente le CSS de `/widget` (généré) et le style des Adaptive Cards (conteneurs `emphasis`, coins arrondis, image de fond `public/widget/glass-bg.png` en option). Le flou réel n'existe pas dans une Adaptive Card : il dépend du thème Windows.
- **Démarrage automatique** : PWA, raccourci dans le dossier Démarrage (`apps/desktop-widgets/windows/autostart/install-autostart.ps1`, sans droits administrateur, sans jeton). Widget Board : lancé par Windows à la demande, rien à installer côté démarrage (à valider).
- **Structure native** : `apps/desktop-widgets/windows/` (README d'installation, stubs C# et manifeste MSIX non compilés, lots restants). **Rien n'a été exécuté sur Windows.**
- **Question ouverte** : le Widget Board vit dans le panneau Widgets, pas librement sur le bureau. Si le widget doit être posé sur le fond d'écran avec un vrai verre (Mica / acrylique), il faudra une fenêtre native (WinUI 3 / WebView2) qui réutilise `/widget` ; elle reste hors scope tant que le spike n'a pas tranché (lot W-5).

## Addendum 2 : fenêtre native sur le bureau, WPF + WebView2 (lot W-5, 2026-12-04)

Statut : **proposé, non validé sur Windows.** Le code est écrit et compilé (syntaxe, XAML) depuis une VM Linux ; aucune exécution sur Windows. Cet addendum **remplace** les mentions « fenêtre compagnon WebView2 : hors scope » et « W-5 conditionnel, après W-2 » : Marius a demandé la fenêtre native sur le bureau sans attendre le résultat du spike Widget Board. Le Widget Board (voie B) et la PWA (voie A) restent disponibles ; la fenêtre native est une **voie C** qui n'en dépend pas. Aucun changement de schéma, de migration, d'endpoint `/api/v1`, d'`isPublicPath()`.

### Décision

- **Technologie : WPF (.NET 8, `net8.0-windows`) + WebView2.** WinUI 3 écarté : paquetage MSIX / Windows App SDK, plus de pièces mobiles, et rien dans le besoin (une fenêtre sans bordure qui affiche une page) ne l'exige. WPF se publie en un dossier d'exécutable, sans signature ni identité de paquet. Compromis accepté : le verre vient de DWM / de la composition de fenêtre, pas du système de visuels WinUI.
- **Fenêtre** : `WindowStyle=None` + `WindowChrome` (pas de barre de titre, bord redimensionnable de 6 px laissé libre de la WebView2 pour qu'elle ne le recouvre pas), hors barre des tâches, non activable (`WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE`, `ShowActivated=False`), **collée au bureau, visible pendant « Afficher le bureau » (Win + D)** : la fenêtre n'est pas mise en bas absolu (`HWND_BOTTOM`, derrière le bureau) mais **juste au-dessus de la fenêtre shell qui porte les icônes** (`Progman`, ou le `WorkerW` qui contient `SHELLDLL_DefView`), et chaque demande de z-order (`WM_WINDOWPOSCHANGING`) y est redirigée. Win + D remonte cette fenêtre shell : le widget le détecte (évènement `EVENT_SYSTEM_FOREGROUND`, veille de 750 ms, message `TaskbarCreated`) et se replace au-dessus d'elle ; réduit malgré tout, il est restauré sans activation. C'est la technique de Rainmeter (« sur le bureau »). **Alternative écartée pour cette version : le parentage `WorkerW` / `Progman`** (fenêtre enfant du bureau, comme les fonds d'écran animés) : un enfant n'a ni flou acrylique réel ni transparence WebView2 assurée, reçoit mal la souris, et la structure du bureau diffère entre Windows 10 et Windows 11 24H2. Elle reste la solution de repli si la technique retenue ne tient pas sur un poste réel (perte du flou du fond d'écran). Une seule instance (mutex). Position et taille mémorisées dans `%LOCALAPPDATA%\VersatechOS\Widget\settings.json` (hors secret), ramenées à l'écran si celui-ci a disparu.
- **Fond** : trois modes, réglables au clic droit. *Acrylique* (défaut) : `SetWindowCompositionAttribute` avec `ACCENT_ENABLE_ACRYLICBLURBEHIND`, API **non documentée** mais stable, choisie parce que Mica / acrylique système deviennent plats dès que la fenêtre perd le focus, ce qui est son état permanent ; teinte très légère (~20 % d'alpha) pour laisser voir le wallpaper ; *Mica* : `DWMWA_SYSTEMBACKDROP_TYPE`, Windows 11 22621 ou plus ; *Opaque*. « Effets de transparence » désactivé dans Windows : opaque d'office. La WebView2 est transparente (`DefaultBackgroundColor`) ; `/widget/host` force `html`/`body` transparents et un voile quasi nul (pas de canevas opaque). Le HUD affiche anneaux sites / Go restants / état, plus barres RAM et charge 1 min exposées par `GET /api/v1/cockpit` (`storage` + `host`).
- **Page** : la fenêtre ne charge que `<base>/widget/host`, une coquille **sans session** qui ne contient aucune donnée CRM. Elle est la seule page de `/widget` à passer sans connexion (`isWidgetHostPath`, exact `/widget/host`, hors `isPublicPath()`, test de non-régression pour `/widget`, `/widget/manifest.webmanifest`, `/api/v1/*`, `/api/ai`). Sans pont natif (navigateur ordinaire), elle affiche « Fenêtre Windows uniquement » et ne lit rien.
- **Jeton (sections 2 et 6 inchangées)** : Credential Manager, cible `VersatechOS/ApiAccessToken`, persistance locale à la machine. **C'est le code natif, pas la page, qui appelle `GET /api/v1/cockpit`** avec `Authorization: Bearer`, et qui renvoie le corps brut à la page (via `window.chrome.webview.postMessage`) ; la page le valide avec le même `parseCockpitEnvelope` que la PWA. Le jeton ne traverse donc jamais le pont, la page, un cookie, un fichier, un argument de ligne de commande, le journal ni le presse-papiers une fois la saisie validée (le presse-papiers est vidé s'il contient encore le jeton). Changer l'adresse exige de ressaisir le jeton (il n'est jamais envoyé à une autre origine sans accord). Sans cookie de session, l'API ne peut pas retomber sur un cookie (ADR-015) : un Bearer invalide est refusé tel quel, un 401 s'affiche « Reconnexion nécessaire » sans boucle.
- **Appels** : un à la fois, 5 secondes minimum entre deux, réponse en cache entre-temps ; HTTPS seulement (http accepté uniquement en boucle locale, pour les essais), aucune redirection suivie, délai de 10 s, corps limité à 1 Mio, jeton d'abord vérifié (ASCII, sans espace). Mêmes cadences, états et textes que la PWA (`shared/`, section 3). Hors ligne ou réseau pas prêt à l'ouverture de session : page de repli locale statique et nouvelle tentative à 10 / 30 / 60 / 120 / 300 s.
- **Surface WebView2 réduite** : navigation limitée à `/widget/host` de l'origine configurée, liens externes cliqués (même origine seulement) ouverts dans le navigateur par défaut (jamais sur une redirection), nouvelles fenêtres, téléchargements et permissions refusés, outils de développement désactivés, aucun script injecté, messages acceptés seulement de la page hôte.
- **Journal local** `widget.log` (100 Kio) : codes d'erreur et noms de types seulement, jamais message d'exception, URL, jeton, ni donnée du cockpit.
- **Autostart** : `windows/autostart/install-autostart.ps1 -Mode Native -ExePath …` crée le raccourci du dossier Démarrage (`Versatech OS - Widget bureau.lnk`) ; le mode `Pwa` reste le défaut. `desktop-window/install.ps1` compile (`dotnet publish`, dépendant du framework) vers `%LOCALAPPDATA%\VersatechOS\Widget\app`. Pas de droits administrateur, pas de registre.

### Tests

Sous Linux : `src/Core` (URL, politique de liens, réglages, bornes de fenêtre, client HTTP injectable, protocole du pont, cadence) est testé par 110 tests xUnit (`npm run test:windows-core`, hors `npm test` car il exige le SDK .NET) ; le pont et la page hôte par `host-bridge.test.ts` et `auth.test.ts` ; `desktop-window.invariants.test.ts` garde les contrats entre C# et le reste (types de messages, cible Credential Manager, Bearer à un seul endroit, `HWND_BOTTOM`, scripts ASCII / CRLF). Le projet WPF **compile** sous Linux avec `-p:EnableWindowsTargeting=true` (vérifie syntaxe et XAML, pas le comportement).

### Non validé (à tester par Marius sur Windows)

Voir la liste à cocher de `apps/desktop-widgets/windows/desktop-window/README.md`. Les risques réels : (1) rendu d'une **WebView2 transparente sur un fond acrylique / Mica** dans WPF (zone « airspace », point le plus fragile ; repli *Opaque* prévu) ; (2) maintien **au-dessus du bureau et sous les applications**, et **survie à Win + D** (aucune garantie à 100 % sans essai sur Windows : au pire le widget clignote moins d'une seconde ; sinon bascule vers le parentage au bureau) ; (3) événement de **menu contextuel** WebView2 ; (4) échelles d'affichage différentes selon les écrans pour la position mémorisée ; (5) P/Invoke du Credential Manager ; (6) `install.ps1` et le raccourci ; (7) postes d'entreprise (AppLocker, WDAC) : l'exécutable n'est **pas signé** (signature : lot W-4). Le paquet NuGet `Microsoft.Web.WebView2` est épinglé (1.0.2739.15) et se restaure sous Linux.

### Conséquences

- Deux surfaces de rendu pour la même logique : `/widget` (session, PWA) et `/widget/host` (pont natif). Elles partagent `WidgetClient`, `shared/` et le CSS glass, avec une seule différence, la source des données.
- L'émission d'un jeton en production passe par l'écran admin `/parametres/widget` (lot W-6, ADR-015 addendum) : jeton `cockpit.read`, 60 jours par défaut, 90 au plus, affiché une seule fois.
- Si WPF / WebView2 ne tient pas le verre ou le z-order, l'alternative suivante est WinUI 3 (même page hôte, même pont) ; la coquille `/widget/host` et `Core` sont réutilisables.
