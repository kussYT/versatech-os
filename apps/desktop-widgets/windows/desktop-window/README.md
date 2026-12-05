# Widget bureau Windows (fenêtre native) : installation pas à pas

Lot **W-5**. Une petite fenêtre **sans bordure, posée sur le bureau, sous toutes vos autres fenêtres et qui reste visible avec Win + D (« Afficher le bureau »)**, avec un fond translucide (verre) et le contenu de la page `/widget` de Versatech OS. Elle se relance seule à l'ouverture de session, retient sa position et sa taille, et range le jeton d'accès dans le **Gestionnaire d'informations d'identification de Windows** (Credential Manager), jamais dans un fichier.

> **Honnêteté** : ce code a été écrit et compilé (vérification de syntaxe seulement) depuis une machine Linux. **Il n'a jamais tourné sur Windows.** Il est possible que l'affichage translucide, le placement « sous les autres fenêtres » ou un détail d'installation demande un correctif. La liste de ce qui reste à vérifier est tout en bas ; merci de la cocher et de me dire ce qui ne va pas. La PWA reste disponible en repli (voir [../README.md](../README.md)).

## Ce qu'il vous faut

- Windows 10 ou 11 (le verre « acrylique » marche sur les deux ; l'option « Mica » demande Windows 11).
- Le **runtime WebView2** : déjà présent sur Windows 11 et sur Windows 10 à jour (il vient avec Edge). Sinon : <https://developer.microsoft.com/microsoft-edge/webview2/> (« Evergreen Standalone Installer »).
- Le **SDK .NET 8** (une seule fois). Dans PowerShell : `winget install Microsoft.DotNet.SDK.8`, puis **fermez et rouvrez PowerShell**.
- L'adresse de votre Versatech OS (par exemple `https://os.exemple.fr`) et un **jeton d'accès** `cockpit.read` (voir « Obtenir un jeton »).

## Installer (5 minutes)

1. Récupérez le dépôt (`git clone` ou « Download ZIP » sur GitHub, puis dézippez).
2. Ouvrez **PowerShell** (pas besoin d'être administrateur) dans le dossier `apps\desktop-widgets\windows\desktop-window` du dépôt.
3. Lancez d'abord un essai à blanc, qui n'écrit rien :

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\install.ps1 -WhatIf
   ```

4. Puis l'installation réelle :

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\install.ps1
   ```

   Elle compile le widget, le copie dans `%LOCALAPPDATA%\VersatechOS\Widget\app`, crée le raccourci de démarrage automatique et lance le widget. `-ExecutionPolicy Bypass` ne vaut que pour ce lancement ; vous pouvez lire `install.ps1` avant (il fait ce qui est écrit au-dessus, rien d'autre).
5. Au premier lancement, une fenêtre **Configuration** s'ouvre :
   - **Adresse** : l'adresse de Versatech OS, en `https://`, sans rien après le nom de domaine.
   - **Jeton** : collez-le. Il part dans le Credential Manager de Windows. Le presse-papiers est vidé ensuite s'il contient encore le jeton.
   - **Expiration** : la date d'expiration du jeton (60 jours conseillés, 90 au plus). Le widget vous prévient 14 jours avant.
   - Cliquez **Enregistrer**. Le widget affiche votre cockpit.
6. Déplacez la fenêtre en faisant glisser la **barre du haut** (trois petits points), redimensionnez-la par les bords. Position et taille sont retenues.

Pour vérifier le démarrage automatique : fermez votre session Windows et rouvrez-la. Le widget doit réapparaître seul, à la même place. Si le réseau n'est pas encore prêt, il affiche « Pas de connexion » et réessaie tout seul (toutes les 10 secondes au début, puis moins souvent).

## Utiliser

**Clic droit sur la barre du haut** (ou n'importe où dans le widget) :

| Menu | Effet |
| --- | --- |
| Actualiser | Recharge les chiffres tout de suite (pas plus d'une fois toutes les 5 secondes). |
| Configurer… | Change l'adresse, remplace ou supprime le jeton, change l'expiration. |
| Ouvrir dans le navigateur | Ouvre Versatech OS dans votre navigateur. |
| Fond | **Acrylique** (verre flou, défaut), **Mica** (Windows 11), **Opaque** (aucune transparence). |
| Réinitialiser position et taille | Remet la fenêtre en haut à droite de l'écran principal. |
| Quitter | Ferme le widget (il reviendra à la prochaine ouverture de session). |

Si dans Windows les **Effets de transparence** sont désactivés (Paramètres → Personnalisation → Couleurs), le widget passe tout seul en opaque.

## Win + D (« Afficher le bureau ») : ce qui est fait, ce qui n'est pas garanti

Objectif : le widget est un HUD collé au bureau ; Win + D ne doit pas le cacher comme une fenêtre normale. Ce que fait le code (`src/Platform/DesktopLayer.cs`, technique de Rainmeter en mode « sur le bureau ») :

1. La fenêtre est une **fenêtre d'outil non activable** (pas de barre des tâches, pas de Alt + Tab, pas de bouton réduire), que Win + D ne réduit normalement pas.
2. Elle est placée **juste au-dessus de la fenêtre du bureau** (celle qui porte les icônes : `Progman` ou le `WorkerW` qui contient `SHELLDLL_DefView`), donc sous toutes les applications. Elle n'est **pas** mise tout en bas (`HWND_BOTTOM`) : elle passerait derrière le bureau.
3. Win + D remonte la fenêtre du bureau au premier plan : le widget le détecte (évènement système « premier plan », contrôle toutes les 750 ms, message `TaskbarCreated` après un redémarrage d'Explorer) et **se replace au-dessus d'elle**. Si Windows l'a quand même réduite, elle est restaurée sans prendre le focus.

**Pourquoi pas un enfant du bureau (parentage `WorkerW` / `Progman`) ?** C'est l'autre technique connue (utilisée par les fonds d'écran animés). Elle a été écartée pour cette version : une fenêtre enfant du bureau perd le **flou acrylique réel** (réservé aux fenêtres de premier niveau) et la **transparence de la WebView2**, et ne reçoit pas toujours la souris (menu, déplacement). La structure des fenêtres du bureau change aussi selon la version de Windows (Windows 10, Windows 11 24H2). Si la technique ci-dessus ne tient pas sur votre poste, c'est la prochaine piste, au prix du flou réel (le verre resterait celui de la page, sans flou du fond d'écran).

**Note honnête :** ce code n'a **jamais été exécuté sur Windows** (il est écrit et compilé depuis Linux). Je n'ai donc **aucune garantie que Win + D laisse le widget visible à 100 %** : le comportement de l'Explorateur varie selon la version de Windows, le thème et les réglages (Aero Peek, bureaux virtuels, plusieurs écrans). Au pire, vous pouvez voir le widget **disparaître puis réapparaître** au bout de moins d'une seconde. Le fichier journal (`widget.log`) ne trace pas ces repositionnements ; si vous constatez un défaut, notez : version de Windows, nombre d'écrans, ce qui se passe pendant Win + D (disparaît / clignote / reste), et après un second Win + D.

## Si ça ne marche pas

| Symptôme | À essayer |
| --- | --- |
| `dotnet` introuvable | Installez le SDK .NET 8 (voir plus haut), **rouvrez** PowerShell. |
| Message « WebView2 requis » au lancement | Installez le runtime WebView2 (lien plus haut). |
| Fenêtre invisible ou hors écran | `%LOCALAPPDATA%\VersatechOS\Widget\app\VersatechOS.DesktopWidget.exe --reset-position` |
| Fenêtre noire ou fond blanc plein | Menu → **Fond → Opaque**, et dites-moi quel fond ne marche pas. |
| La fenêtre passe au-dessus de mes applications | Notez dans quelles circonstances (après Win + D ? au démarrage ?). |
| Le widget disparaît pendant Win + D | Voir la section « Win + D » ci-dessus : notez la version de Windows et ce que vous voyez, je passerai à la technique du parentage au bureau. |
| « Reconnexion nécessaire » | Le jeton est refusé ou expiré : Menu → Configurer…, collez un nouveau jeton. |
| « Pas de connexion » | Réseau ou adresse : Menu → Configurer… pour vérifier l'adresse ; le widget réessaie seul. |
| Rouvrir la configuration | `...\VersatechOS.DesktopWidget.exe --configure` (marche aussi si le widget tourne déjà : l'option est transmise à la fenêtre ouverte) |

Journal (codes d'erreur seulement, **jamais** le jeton, ni l'adresse, ni les chiffres) : `%LOCALAPPDATA%\VersatechOS\Widget\widget.log`. Si vous me signalez un problème, joignez-le (relisez-le d'abord).

## Obtenir un jeton

Le jeton est de type `cockpit.read` (lecture seule du cockpit) et vit au plus 90 jours (ADR-015). Un **administrateur** l'émet depuis Versatech OS (lot W-6), sans script :

1. Connectez-vous avec un compte `ADMIN`, ouvrez **Paramètres → Widget bureau Windows → Gérer le jeton** (`/parametres/widget`).
2. Gardez 60 jours (90 au plus), laissez « Tous les projets » (ou choisissez une sélection si vous avez plus de 50 projets), cliquez **Émettre le jeton**.
3. Copiez **l'adresse** et le **jeton** affichés : le jeton n'apparaît **qu'une seule fois** (le serveur n'en garde que l'empreinte). Notez la date d'expiration.
4. Collez l'adresse, le jeton et l'expiration dans la fenêtre Configuration du widget. Ne partagez jamais le jeton par mail ou messagerie.

Pour remplacer un jeton (rotation, poste perdu), émettez-en un nouveau en cochant « Révoquer les jetons actifs du widget », ou révoquez l'ancien dans la liste « Jetons actifs » : le widget concerné passe en « Reconnexion nécessaire ». Un projet créé après l'émission n'est pas dans le périmètre : réémettez un jeton pour l'ajouter. Pour essayer sur une base locale fictive, `npm run db:issue-api-token` reste possible (bases `*_test` seulement).

## Désinstaller

```powershell
# Retire le widget, le démarrage automatique et les fichiers de l'application (réglages et jeton conservés).
powershell -ExecutionPolicy Bypass -File .\install.ps1 -Uninstall

# Retire aussi réglages, journal, données WebView2 et le jeton du Credential Manager.
powershell -ExecutionPolicy Bypass -File .\install.ps1 -Uninstall -PurgeData
```

Retrait manuel du seul démarrage automatique : supprimer `Versatech OS - Widget bureau.lnk` dans le dossier `shell:startup`, ou `..\autostart\install-autostart.ps1 -Mode Native -Remove`. Le jeton est supprimé par l'application elle-même (`VersatechOS.DesktopWidget.exe --delete-token`, appelé par `-PurgeData`). Il peut aussi être supprimé à la main : Panneau de configuration → Gestionnaire d'informations d'identification → Informations d'identification Windows → `VersatechOS/ApiAccessToken`. Mettre à jour le widget = relancer `install.ps1` (il arrête l'ancienne version).

## Comment ça marche (court)

- La fenêtre (C#, WPF) héberge **WebView2** et charge uniquement `<votre adresse>/widget/host`, une page **sans connexion** qui ne contient aucune donnée : elle demande les chiffres à la fenêtre.
- C'est **la fenêtre native** (pas la page) qui appelle `/api/v1/cockpit` avec le jeton (lu dans le Credential Manager à chaque appel) et renvoie le résultat à la page, qui l'affiche. Le jeton ne passe jamais dans la page, un cookie, un fichier, une ligne de commande ou le journal.
- Un seul appel à la fois, 5 secondes d'écart au minimum ; mêmes cadences et mêmes états (chargement, ok, périmé, hors ligne, reconnexion, jeton bientôt expiré) que la PWA.
- La navigation est verrouillée à votre adresse ; les liens externes s'ouvrent dans le navigateur.
- Code : `src/Core` (logique pure, 110 tests `dotnet test` sous Linux), `src/Platform` (Win32), `src/MainWindow.xaml(.cs)`, `src/ConfigWindow.xaml(.cs)`. Décision : [ADR-016, addendum 2](../../../../docs/ADR-016-DESKTOP-WIDGETS.md).

## Ce qui n'est PAS validé (à tester sur Windows)

Cochez ce qui marche, signalez le reste.

- [ ] `install.ps1` compile et installe (jamais exécuté).
- [ ] La fenêtre s'ouvre sans bordure, déplaçable par la barre du haut, redimensionnable par les bords (marge de 6 px).
- [ ] **Fond translucide / glass** : acrylique (Win 10/11) et Mica (Win 11) — le wallpaper doit se voir à travers la fenêtre (pas un rectangle noir opaque). Le fond d'une WebView2 transparente posée sur un fond DWM dans WPF est le point le plus fragile. Menu → Fond → Opaque en repli.
- [ ] **HUD monitoring** : trois anneaux (sites up, Go restants / disque hôte, état sites). « Go restants » = `fs.statfs` du serveur Next.js (`storage` du cockpit) ; `N/D` si la lecture échoue. Les compteurs sites viennent du monitoring HTTP/SSL déjà en base (VTOS-14), pas d'une sonde à la volée.
- [ ] Reste **sous** les autres fenêtres, y compris après un clic dessus et un changement de bureau virtuel.
- [ ] **Win + D** : le widget reste visible (ou ne disparaît que très brièvement), et le second Win + D rend bien la main aux applications. Tester aussi avec le clic sur la zone « Afficher le bureau » de la barre des tâches et avec Win + Virgule (aperçu du bureau). Technique : fenêtre d'outil non activable placée juste au-dessus de la fenêtre du bureau et replacée à chaque Win + D ; non vérifiée.
- [ ] Le **clic droit** ouvre bien le menu du widget (l'événement WebView2 de menu contextuel), et le menu se ferme au clic ailleurs (la fenêtre n'est pas activable).
- [ ] Si la WebView2 s'arrête, le widget se ferme proprement et revient à la prochaine ouverture de session (relancez `VersatechOS.DesktopWidget.exe` à la main sinon).
- [ ] Position et taille retenues, y compris avec **plusieurs écrans** ou **plusieurs échelles d'affichage** ; fenêtre ramenée à l'écran si l'écran a disparu.
- [ ] Changer l'adresse dans Configurer… demande de recoller le jeton.
- [ ] Jeton écrit/lu/supprimé dans le Credential Manager (`VersatechOS/ApiAccessToken`).
- [ ] Démarrage automatique après fermeture/réouverture de session ; reprise propre quand le réseau n'est pas encore là.
- [ ] Thème clair/sombre, « Effets de transparence » désactivés, contraste élevé.
- [ ] Une seule instance : relancer l'exe ne crée pas de seconde fenêtre ; `--reset-position` et `--configure` agissent sur la fenêtre déjà ouverte.
- [ ] `install.ps1 -Uninstall -PurgeData` supprime bien le jeton (vérifier dans le Gestionnaire d'informations d'identification).
- [ ] Une seule fenêtre au démarrage : si le raccourci de la PWA existe aussi, retirez-le (`..\autostart\install-autostart.ps1 -Mode Pwa -Remove`).
- [ ] Cas particulier non géré : les ordinateurs gérés par une entreprise (AppLocker, WDAC) peuvent bloquer un exécutable non signé ; le widget n'est **pas signé** (voir lot W-4 pour la signature).
