# Widgets Versatech OS sur Windows : installation et démarrage automatique

Cible confirmée par Marius (2026-12-04) : **widget natif sur le bureau Windows, visuel glass**, lancé au démarrage. Décision d'architecture : [ADR-016](../../../docs/ADR-016-DESKTOP-WIDGETS.md). Procédure du spike : [SPIKE.md](../SPIKE.md).

> **Rien dans ce dossier n'a été exécuté sur Windows.** Il a été écrit depuis une VM Linux. Chaque étape ci-dessous est marquée **[livré et testé sur Linux]** ou **[à valider sur Windows]**.

## Trois voies, une seule logique

**Voie C (lot W-5, la voie « sur le bureau »)** : fenêtre native sans bordure, posée sous les autres fenêtres et visible avec Win + D, verre acrylique / Mica, démarrage automatique, jeton dans le Credential Manager. Installation pas à pas : **[desktop-window/README.md](desktop-window/README.md)**. Écrite et compilée sous Linux, **jamais exécutée sur Windows**.

| | Voie A : PWA « Aujourd'hui » (Edge) | Voie B : Widget Board (natif, MSIX) |
| --- | --- | --- |
| État | Livrée, glass poli, testée dans Chromium sur Linux | Structure et stubs uniquement : **non construite, non installée** |
| Où ça s'affiche | Petite fenêtre épinglable n'importe où sur le bureau | Panneau Widgets de Windows 11 (Win + W) |
| Secret | Aucun (session du navigateur) | Jeton `cockpit.read` dans le Credential Manager |
| Démarrage auto | Raccourci dossier Démarrage (script fourni) | Géré par Windows (voir plus bas) |
| Glass | CSS `backdrop-filter` sur un fond dégradé | Thème Windows + image de fond translucide (option) |

Les deux voies partagent `shared/` (états, cadence, textes, liens) et `design/glass-tokens.ts` (couleurs, verre).

### Limite à connaître avant d'aller plus loin

Un widget du Widget Board vit dans **le panneau Widgets** (Win + W), pas librement posé sur le bureau. Si l'objectif est un widget **collé sur le fond d'écran**, avec un vrai verre translucide (Mica / acrylique), ni la PWA ni le Widget Board ne le font : c'est la **voie C** (fenêtre WPF + WebView2, lot W-5, livrée, à valider sur Windows) qui réutilise la logique et le rendu de `/widget` via la page `/widget/host`.

## Voie A : PWA (à utiliser dès maintenant)

### Installer (une fois)

1. **[à valider sur Windows]** Dans Edge, ouvrir `https://<instance>/widget?format=medium`, se connecter.
2. Menu `…` → **Applications** → **Installer ce site en tant qu'application** → « Versatech OS — Aujourd'hui ».
3. Redimensionner (étroite = Compact, haute = Large) ; épingler à la barre des tâches si souhaité.
4. Le glass suit le thème Windows (clair / sombre) et respecte « Effets de transparence » : désactivé, les panneaux deviennent opaques.

### Lancement automatique à l'ouverture de session

Deux options, au choix. Dans les deux cas, Edge doit rester connecté à Versatech OS (la session est un cookie) ; sans session, le widget affiche « Reconnexion nécessaire ».

**Option 1, sans script (réglage Edge)** **[à valider sur Windows]** : `edge://apps` → l'application « Versatech OS — Aujourd'hui » → **Détails** → activer le démarrage à l'ouverture de session si l'option est proposée dans votre version d'Edge. Je n'ai pas pu confirmer son libellé exact ; si elle est absente, utiliser l'option 2.

**Option 2, raccourci dans le dossier Démarrage** (`autostart/install-autostart.ps1`, **[à valider sur Windows]**, jamais exécuté) :

```powershell
# Lire le script d'abord. Il ne crée qu'un raccourci dans shell:startup ; -WhatIf n'écrit rien.
powershell -ExecutionPolicy Bypass -File .\install-autostart.ps1 -BaseUrl https://<instance> -Format medium -WhatIf

# Avec l'identifiant de la PWA installée (edge://apps → Détails → ID) : ouvre l'application installée.
powershell -ExecutionPolicy Bypass -File .\install-autostart.ps1 -BaseUrl https://<instance> -AppId <id de 32 lettres>

# Sans AppId : fenêtre Edge en mode application, taille et position choisies.
powershell -ExecutionPolicy Bypass -File .\install-autostart.ps1 -BaseUrl https://<instance> -Width 380 -Height 640 -X 40 -Y 80

# Retirer le démarrage automatique.
powershell -ExecutionPolicy Bypass -File .\install-autostart.ps1 -Remove
```

Le script n'a besoin ni de droits administrateur, ni de jeton, ni du registre en écriture. `-ExecutionPolicy Bypass` ne vaut que pour ce lancement. Vérifier : se déconnecter / reconnecter la session Windows ; la fenêtre doit apparaître. Retrait manuel équivalent : supprimer `Versatech OS - Aujourd-hui.lnk` dans `shell:startup`.

Limite : la fenêtre PWA est une fenêtre Edge. Le flou n'agit que sur le fond dégradé de la page, pas sur le bureau derrière.

## Voie B : Widget Board (natif)

### Prérequis **[à valider sur Windows]**

Windows 11 avec Widget Board et Windows Web Experience Pack à jour, mode développeur, Visual Studio 2022 (« .NET desktop » + Windows App SDK) ou SDK .NET + SDK Windows, certificat de **test** auto-signé (jamais de certificat de production dans le dépôt), un jeton `cockpit.read` émis sur une base fictive `*_test` (voir `../README.md`).

### Construire et installer **[à valider sur Windows]**

Le dossier `provider/` contient des **stubs non compilés** (voir `provider/README.md`). Marche à suivre :

1. Suivre `SPIKE.md` étapes 1 à 3 avec le modèle officiel (widget « Bonjour », puis `cards/ok.*.json`).
2. Une fois le spike validé, remplacer le boilerplate COM de `provider/Program.cs` par celui du modèle, puis porter la logique de `shared/` (voir TODO dans `provider/*.cs`).
3. Générer le MSIX, le signer avec le certificat de test, l'installer (`Add-AppxPackage`), activer le widget dans « Ajouter des widgets », l'épingler.
4. Écrire le jeton dans le Credential Manager (cible `VersatechOS/ApiAccessToken`) via l'écran de configuration du provider (non écrit) ; jamais par `cmdkey` avec la valeur en argument.

### Démarrage automatique

Le provider est un serveur COM lancé **par Windows à la demande** (Widget Board). Il n'y a ni service ni raccourci Démarrage à créer : une fois le widget épinglé, il revient à l'ouverture du panneau. **[à valider sur Windows]** : que l'état épinglé survive au redémarrage, et qu'aucune configuration supplémentaire ne soit nécessaire pour les widgets tiers.

## Glass : ce qui est faisable où

| Élément | PWA | Adaptive Card (Widget Board) |
| --- | --- | --- |
| Fond dégradé doux | Oui (`widget-glass.css`) | Image `glass-bg.png` translucide, option `glassBackground` **[à valider]** |
| Flou d'arrière-plan réel | Seulement sur la page | Non : pas d'API ; c'est le thème Windows qui décide |
| Panneaux / lignes | `backdrop-filter`, bordure claire, reflet | Conteneurs `style: emphasis`, `roundedCorners` **[à valider]** |
| Clair / sombre | `prefers-color-scheme` | Thème Windows |
| Accessibilité | contraste AA vérifié par test, transparence réduite, contraste élevé | Couleurs nommées Adaptive Card |

Jetons : `design/glass-tokens.ts` (source unique). Après modification : `npm run widgets:glass` (CSS) et `npm run widgets:cards` (cartes), les tests échouent si les fichiers générés sont périmés.

## À valider sur Windows (liste de contrôle)

- [ ] Installation PWA depuis Edge, rendu du verre en clair et en sombre, « Effets de transparence » désactivé.
- [ ] Raccourci Démarrage : apparition après reconnexion de session, avec et sans `-AppId`, position et taille.
- [ ] Option Edge de démarrage automatique des applications (existence et libellé).
- [ ] Widget Board : installation MSIX de test, épinglage, persistance après redémarrage.
- [ ] Adaptive Card 1.5, `roundedCorners`, `style: emphasis`, `backgroundImage` distante : acceptés ou non.
- [ ] Ouverture d'URL depuis une carte (`Action.OpenUrl` ou `Action.Execute` + `open`).
- [ ] Credential Manager : lecture / écriture / suppression, rien dans les journaux.
- [ ] Disponibilité des widgets tiers pour la région (EEE) et distribution hors poste de développement.
- [ ] Un widget peut-il être posé sur le bureau lui-même, ou faut-il la fenêtre native (voir « Limite »).
