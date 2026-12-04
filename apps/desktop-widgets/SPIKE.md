# Spike Widget Board Windows 11 — procédure

Statut : **cible confirmée par Marius (2026-12-04) : widget bureau natif Windows + visuel glass, lancé au démarrage.** La PWA n'est plus qu'un repli et une base de visuel ; elle n'est pas l'objectif.

Spike lui-même : **non exécuté**. Il exige un Windows 11 de test et un MSIX, impossibles sur la VM Linux de l'agent. Ce document est la procédure à suivre par Marius, avec les critères d'acceptation de l'[ADR-016](../../docs/ADR-016-DESKTOP-WIDGETS.md).

| Élément | Statut |
| --- | --- |
| Cible produit | Confirmée : widget natif + glass + démarrage auto |
| Structure `windows/` (README Windows, script de démarrage, stubs C# / manifeste MSIX) | Livrée, **non construite, non installée** |
| Jetons glass communs PWA + cartes (`design/glass-tokens.ts`), cartes glass (`cards/glass/`), polish glass de `/widget` | Livrés, testés sous Linux (Chromium headless) |
| Démarrage auto PWA (`windows/autostart/install-autostart.ps1`) | Écrit, **jamais exécuté** |
| Build / installation MSIX, Widget Board, Credential Manager, signature, distribution | **À faire sur Windows** (lots dans `windows/TICKETS.md`) |
| Widget posé librement sur le bureau (et non dans le panneau Widgets) | **Inconnu** pour le Widget Board : voir étape 8. **Voie C livrée (W-5)** : fenêtre native WPF + WebView2 collée au bureau et replacée au-dessus du bureau à chaque Win + D (`windows/desktop-window/`), compilée sous Linux, **jamais exécutée sur Windows** |

Rappel : « sur le bureau » peut vouloir dire le panneau Widgets (Win + W) ou le fond d'écran. Le Widget Board n'offre a priori que le panneau ; un vrai verre translucide sur le bureau demande une fenêtre native : elle est livrée (lot W-5, [ADR-016 addendum 2](../../docs/ADR-016-DESKTOP-WIDGETS.md), installation dans [`windows/desktop-window/README.md`](windows/desktop-window/README.md)) et attend sa validation sur Windows. Les étapes ci-dessous concernent le Widget Board seul ; la validation de la fenêtre native suit la liste à cocher de son README.

Les noms d'API Microsoft ci-dessous viennent de la documentation publique de Windows App SDK et **n'ont pas été vérifiés dans cet environnement**. En cas de divergence, la documentation officielle (learn.microsoft.com, « Widgets » dans Windows App SDK) fait foi, et ce fichier doit être corrigé.

## C# dans le dépôt : stubs seulement

`windows/provider/` contient un squelette (projet, manifeste MSIX, `IWidgetProvider`, client HTTP, Credential Manager) **jamais compilé** : la CI ne le construit pas et aucune API Microsoft n'y est vérifiée. La partie vérifiable (comportement, cartes, cadence, états) reste en TypeScript testé dans `shared/`. Le provider complet sera écrit sur Windows une fois ce spike validé, en suivant `shared/` et `cards/`. Ne pas considérer les stubs comme une implémentation.

## Prérequis (à confirmer)

- Windows 11 avec Widget Board, mode développeur activé, Windows Web Experience Pack à jour.
- Visual Studio 2022 avec les charges de travail « .NET desktop » et « Windows App SDK / WinUI » (ou `dotnet` + SDK Windows 10/11).
- Modèle de projet ou exemple officiel de *widget provider* (Windows App SDK). Le suivre tel quel pour le premier essai.
- Un certificat de signature de test pour le sideload du MSIX (jamais de certificat de production dans le dépôt).

## Étapes

1. **Widget « Bonjour »** : créer le provider du modèle officiel, une définition de widget avec les trois tailles (small / medium / large), sideload du MSIX. Noter si le widget apparaît dans « Ajouter des widgets ».
2. **Carte fictive** : remplacer la carte par le contenu de `cards/ok.large.json`, puis `ok.medium.json` et `ok.compact.json` (copier le JSON tel quel, c'est un gabarit sans donnée réelle). Noter si la version `1.5` est acceptée, sinon essayer `1.3` et le noter.
3. **Ouverture d'URL** : cliquer une ligne (`Action.OpenUrl`). Si rien ne s'ouvre, passer aux cartes générées avec `linkMode: "execute"` (voir `shared/adaptive-card.ts`) et ouvrir `data.url` dans `OnActionInvoked`. Noter la variante qui fonctionne et le navigateur ouvert.
4. **Deep link et session** : l'URL doit ouvrir `/projets/{id}` ; hors session, Versatech OS renvoie vers `/connexion?from=…` puis revient au bon écran (comportement existant du proxy).
5. **Credential Manager** : écrire une valeur factice dans la cible `VersatechOS/ApiAccessToken` (API `CredWrite`, pas `cmdkey` avec la valeur en argument) ; la relire depuis le provider ; la supprimer. Vérifier qu'elle n'apparaît dans aucun fichier ni journal du provider.
6. **Distribution** : noter ce qu'il faut pour un poste autre que celui de développement (signature, identité de paquet, installation hors Store) et si les widgets tiers sont disponibles pour la région du poste (EEE incluse). Cette disponibilité dépend de la version de Windows et de la politique de Microsoft.
7. **Démarrage automatique** : épingler le widget, redémarrer / rouvrir la session Windows, noter s'il revient seul et sans configuration supplémentaire. Pour la PWA, exécuter `windows/autostart/install-autostart.ps1` (`-WhatIf` d'abord) et noter le résultat.
8. **Bureau vs panneau Widgets** : noter où le widget peut s'afficher (panneau seulement, ou aussi bureau selon la version de Windows). S'il ne peut pas être posé sur le bureau, la fenêtre native (W-5, déjà livrée, `windows/desktop-window/`) est la voie ; sinon accepter le panneau.
9. **Glass** : comparer `cards/ok.*.json` à `cards/glass/ok.*.json` ; noter si `style: emphasis`, `roundedCorners` (1.5) et `backgroundImage` distante sont acceptés, et le rendu en thème clair et sombre.
10. **Appel réel (facultatif, base fictive uniquement)** : avec un jeton `cockpit.read` émis sur une base `*_test` (voir `README.md`), vérifier un appel `GET /api/v1/cockpit` depuis le provider et le traitement d'un 401.

## Critères d'acceptation (ADR-016)

Le Widget Board est retenu si, sur le poste de test : le widget s'installe et s'épingle ; une carte Adaptive Card affiche des données de `today` / `cockpit` fictives ; un clic ouvre `/projets/{id}` dans le navigateur ; le jeton est lu depuis le Credential Manager. Sinon : repli PWA (déjà livré, voir `README.md`), et l'ADR est mis à jour.

## Résultats (à remplir par Marius)

| Critère | Résultat | Notes (version Windows, région, variante OpenUrl / Execute, version Adaptive Card) |
| --- | --- | --- |
| Installation et épinglage | | |
| Carte fictive Compact / Moyen / Large | | |
| Clic -> `/projets/{id}` dans le navigateur | | |
| Jeton lu depuis le Credential Manager | | |
| Distribution hors poste de développement | | |
| Démarrage automatique (widget épinglé, redémarrage) | | |
| Bureau vs panneau Widgets | | |
| Glass : emphasis / roundedCorners / backgroundImage | | |
| Disponibilité région (dont EEE) | | |
| **Décision** : Widget Board ou PWA | | |

## Procédure de test de la PWA sur Windows (Edge)

À faire dans tous les cas, c'est la voie livrée :

1. Installer l'application depuis `/widget` (voir `README.md`).
2. Les trois formats via le menu de raccourcis de l'icône (clic droit) ou le sélecteur en bas de la fenêtre.
3. Clic sur une ligne : le projet s'ouvre dans le navigateur, session conservée.
4. Couper le réseau puis « Actualiser » : la dernière carte reste, avec « Hors ligne · données de HH:mm ».
5. Se déconnecter de Versatech OS dans le navigateur, puis « Actualiser » : « Reconnexion nécessaire » ; le bouton ramène sur `/widget` après connexion.
6. Vérifier que la fenêtre installée ne montre ni barre latérale ni notifications.
