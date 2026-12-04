# Lots restants : widgets bureau Windows

Brouillons prêts à copier dans Plane (l'agent n'a pas d'accès Plane : aucun ticket n'a été créé automatiquement). Contexte : [ADR-016](../../../docs/ADR-016-DESKTOP-WIDGETS.md), [SPIKE.md](../SPIKE.md), [README Windows](README.md). Chaque lot marqué « Windows » exige un poste Windows 11 : l'agent Linux ne peut pas le faire.

| Lot | Titre Plane proposé | Qui | Dépend de |
| --- | --- | --- | --- |
| W-1 | Valider la PWA glass et le démarrage auto sur Windows | Marius (Windows) | PR actuelle |
| W-2 | Spike Widget Board : widget « Bonjour » + cartes `cards/` (MSIX de test) | Marius (Windows) | W-1 |
| W-3 | Provider C# complet : cadence, états, Credential Manager, écran de configuration | Agent + Marius (Windows pour build) | W-2 validé |
| W-4 | Signature MSIX et distribution hors poste de développement | Marius (Windows) | W-3 |
| W-5 | Fenêtre native glass (WPF + WebView2) pour le bureau : **livrée, à valider sur Windows** | Agent (fait), puis Marius (Windows) | Indépendant de W-2 |
| W-6 | Écran admin d'émission / rotation / révocation du jeton `cockpit.read` | Agent | Indépendant |

## W-1 : Valider la PWA glass et le démarrage auto sur Windows

- Installer la PWA depuis Edge, vérifier le verre en clair / sombre, « Effets de transparence » désactivé, contraste élevé.
- Exécuter `windows/autostart/install-autostart.ps1` (`-WhatIf` d'abord), avec et sans `-AppId` ; reconnecter la session Windows.
- Vérifier l'option Edge de démarrage automatique des applications (existence, libellé).
- Corriger le script et `README.md` si besoin. Critère : le widget apparaît seul à l'ouverture de session, taille et position correctes.

## W-2 : Spike Widget Board

- Dérouler `SPIKE.md` étapes 1 à 9 et remplir le tableau de résultats.
- Noter : version Adaptive Card acceptée, `Action.OpenUrl` vs `Action.Execute`, `emphasis` / `roundedCorners` / `backgroundImage`, disponibilité EEE, widget sur le bureau ou panneau seulement.
- Mettre à jour l'ADR-016 (statut + section 1) avec la décision.

## W-3 : Provider C# complet

- Remplacer les stubs de `windows/provider/` en suivant `shared/` (cadence, backoff, 401/403/404, J-14, trois tailles, six états).
- Écran de configuration (URL de base + jeton) écrivant dans le Credential Manager ; rien dans un fichier / journal / ligne de commande.
- Tests du client HTTP contre un faux serveur ; aucun jeton dans les journaux.
- Critère : carte réelle sur base `*_test` avec un jeton `cockpit.read`, 401 traité sans boucle.

## W-4 : Signature MSIX et distribution

- Certificat de signature (test d'abord, puis choix pour la production), identité de paquet, installation hors Store, mise à jour.
- Aucun certificat ni clé dans le dépôt. Procédure d'exploitation (installation, mise à jour, désinstallation).

## W-5 : Fenêtre native glass (WPF + WebView2) : livrée, validation Windows à faire

- Livré : `windows/desktop-window/` (fenêtre sans bordure sous les autres fenêtres, acrylique / Mica / opaque, position mémorisée, démarrage auto `install-autostart.ps1 -Mode Native`, jeton dans le Credential Manager, page `/widget/host`). Décision : ADR-016 addendum 2.
- À faire par Marius sur Windows : dérouler la liste à cocher de `desktop-window/README.md` (installation, fond translucide, z-order, menu clic droit, multi-écrans, démarrage, jeton) et reporter chaque écart.
- Critère : la fenêtre apparaît seule à l'ouverture de session, sous les autres applications, avec le cockpit affiché ; sinon corriger puis mettre à jour l'ADR (statut « proposé » tant que ce n'est pas validé).

## W-6 : Émission du jeton en production (livré : VTOS-26)

- Livré : écran ADMIN `/parametres/widget` (émission `cockpit.read`, 60 j par défaut / 90 max, jeton affiché une seule fois, liste des jetons actifs, révocation, rotation). Voir ADR-015 (Écran d'administration) et `docs/VOS-API-V1.md`.
- Besoin initial :

- Aujourd'hui seul `npm run db:issue-api-token` existe et refuse toute base hors `*_test`. Le provider natif n'est utilisable en production qu'avec un écran admin (émission, expiration ≤ 90 jours, révocation), sans changer le modèle de menace d'ADR-015. Indépendant de Windows.
