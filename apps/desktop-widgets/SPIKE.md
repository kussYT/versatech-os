# Spike Widget Board Windows 11 — procédure

Statut : **non exécuté**. Il exige un Windows 11 de test et un MSIX, impossibles sur la VM Linux de VTOS-17. Ce document est la procédure à suivre par Marius, avec les critères d'acceptation de l'[ADR-016](../../docs/ADR-016-DESKTOP-WIDGETS.md).

Les noms d'API Microsoft ci-dessous viennent de la documentation publique de Windows App SDK et **n'ont pas été vérifiés dans cet environnement**. En cas de divergence, la documentation officielle (learn.microsoft.com, « Widgets » dans Windows App SDK) fait foi, et ce fichier doit être corrigé.

## Pourquoi pas de C# dans le dépôt

Écrire un provider COM / MSIX sans pouvoir le compiler ni l'installer livre du code non vérifié, dans un dossier que la CI ne peut pas construire. La partie vérifiable (comportement, cartes, cadence, états) est en TypeScript testé dans `shared/`. Le provider C# sera écrit une fois le spike validé, en suivant `shared/` et `cards/`.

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
7. **Appel réel (facultatif, base fictive uniquement)** : avec un jeton `cockpit.read` émis sur une base `*_test` (voir `README.md`), vérifier un appel `GET /api/v1/cockpit` depuis le provider et le traitement d'un 401.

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
