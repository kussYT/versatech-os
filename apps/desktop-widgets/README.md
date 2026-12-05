# Widgets bureau Windows — VTOS-17

Ticket : Plane VTOS-17. Décisions : [ADR-016](../../docs/ADR-016-DESKTOP-WIDGETS.md) (section « Mise à jour VTOS-17 »). Contrat HTTP : [VOS-API-V1](../../docs/VOS-API-V1.md), `GET /api/v1/cockpit`.

Ce dossier contient tout ce qui se vérifie sans Windows. **Rien ici n'a été construit ni exécuté sur Windows** : voir « Ce qui n'est pas testé ».

## Contenu

| Chemin | Rôle | Testé |
| --- | --- | --- |
| `shared/` | Logique TypeScript sans Prisma ni import de `src/` : client `GET /api/v1/cockpit`, validation de la réponse, états, cadence de rafraîchissement, avertissement J-14, vue Compact / Moyen / Large, liens profonds, générateur d'Adaptive Cards | Oui, `npm test` (CI) |
| `cards/` | Cartes Adaptive Card d'exemple (3 formats × 6 états), données **fictives**, générées par `npm run widgets:cards` | Oui, le test échoue si elles sont périmées |
| `scripts/` | Génération des cartes d'exemple et des icônes PNG de la PWA (`npm run widgets:icons`) | — |
| `design/` | `glass-tokens.ts` : jetons « glass » communs à la PWA (CSS généré par `npm run widgets:glass`) et aux cartes ; test de contraste AA | Oui, `npm test` (CI) |
| `cards/glass/` | Variante des cartes `ok.*` avec image de fond translucide (`public/widget/glass-bg.png`) | Oui, test de fraîcheur |
| `windows/` | Voie native : README d'installation Windows, script de démarrage automatique (`autostart/`), stubs C# / manifeste MSIX (`provider/`), lots restants (`TICKETS.md`) | **Non**, jamais exécuté ni compilé |
| `windows/desktop-window/` | **Voie C (W-5)** : fenêtre native WPF + WebView2 posée sur le bureau (verre, sous les autres fenêtres, démarrage auto, jeton dans le Credential Manager) ; README d'installation pas à pas ; logique pure testée sous Linux (`npm run test:windows-core`) | **Compilée seulement** (Linux), **jamais exécutée sur Windows** |
| `SPIKE.md` | Procédure du spike Widget Board à exécuter sur Windows, critères d'acceptation, tableau de résultats vide | Non exécutable ici |

Hors de ce dossier, la PWA :

| Chemin | Rôle |
| --- | --- |
| `src/app/widget/page.tsx`, `src/components/widget/widget-client.tsx` | Route `/widget` (session requise), consomme `shared/` |
| `src/components/widget/widget-glass.css`, `glass-tokens.generated.css` | Habillage glass borné à `.wg-root` (clair / sombre, transparence réduite, contraste élevé) |
| `public/widget/manifest.webmanifest`, `public/widget/icon-*.png` | Manifeste et icônes (statiques, sans secret) |
| `src/app/widget/host/page.tsx` | Coquille `/widget/host` pour la fenêtre native : sans session, sans donnée ; les chiffres viennent du pont natif (`shared/host-bridge.ts`), le jeton reste dans le code natif |
| `src/lib/auth/paths.ts` (`isWidgetPath`, `isWidgetHostPath`), `src/components/layout/app-shell.tsx`, `src/app/layout.tsx`, `src/proxy.ts` | `/widget` sans barre latérale ni notifications ; manifeste exclu du proxy comme les autres fichiers statiques |

Le code C# de `windows/provider/` est un squelette non compilé, aucun MSIX n'est construit : voir `SPIKE.md` et `windows/README.md`. Cible confirmée par Marius : **overlay natif** (sans chrome PWA) + glass + démarrage auto. Install Windows : [`windows/desktop-window/README.md`](windows/desktop-window/README.md). La PWA reste un repli.

## Voie prioritaire : overlay natif (W-5 / VA-64)

Sur le PC Windows de Marius :

```powershell
cd apps\desktop-widgets\windows\desktop-window
powershell -ExecutionPolicy Bypass -File .\install.ps1 -BaseUrl https://os.versatech-dev.fr
```

Puis coller un jeton `cockpit.read` (écran `/parametres/widget`). Détail et checklist : [`windows/desktop-window/README.md`](windows/desktop-window/README.md).

## Voie repli : PWA « Aujourd'hui »

La PWA lit `/api/v1/cockpit` avec le **cookie de session du navigateur**. Aucun jeton n'est stocké, saisi ni envoyé : zéro secret sur le poste (ADR-016, repli §1).

- Formats : `?format=compact`, `?format=medium` (défaut), `?format=large`, ou boutons en bas de la fenêtre. Le manifeste expose les trois en raccourcis.
- Contenu : nombre de rendez-vous, nombre de tâches, première action en retard ou du jour (Compact) ; 2 rendez-vous et 3 tâches (Moyen) ; 4 rendez-vous, 6 tâches, compteurs Plane / GitHub / alertes sites, heure des données, raccourcis Tâches / Tournée / Calendrier (Large). L'ordre est celui du serveur ; le widget tronque, il ne reclasse pas. Aucun montant, aucun KPI financier.
- États : chargement, journée vide (« Rien de prévu aujourd'hui »), hors ligne (dernière carte + « Hors ligne · données de HH:mm », heure de Paris), session expirée (401, « Reconnexion nécessaire » → `/connexion?from=/widget`), accès refusé (403/404), erreur sans donnée. Après 401 / 403 / 404, plus aucun appel automatique.
- Cadence : un appel au chargement, puis toutes les 15 min tant que la fenêtre est visible ; aucun appel masquée ; au retour, appel immédiat si les données ont plus de 5 min ; backoff 1 → 2 → 5 → 15 min sur erreur réseau / 5xx ; « Actualiser » limité à un par 30 s.
- Les données restent en mémoire de la page : rien n'est écrit sur disque (ADR-016 §2, cache local).
- Liens profonds : `/projets/{id}`, `/taches`, `/tournee`, `/calendrier`, `/`. Ils s'ouvrent dans le navigateur (`target=_blank`) et réutilisent sa session. Le lien de reconnexion reste dans la fenêtre.

### Installation sur Windows (Marius)

1. Ouvrir Edge sur `https://<instance Versatech OS>/widget?format=medium` et se connecter.
2. Menu `…` → **Applications** → **Installer ce site en tant qu'application** → nommer « Versatech OS — Aujourd'hui ».
3. Épingler à la barre des tâches ou au menu Démarrer ; redimensionner la fenêtre (étroite pour Compact, haute pour Large). Chrome : icône d'installation dans la barre d'adresse.
4. Pas de jeton à créer : la session suit la connexion du navigateur. Une session expirée affiche « Reconnexion nécessaire ».

Dev local : `npm run dev`, puis `http://localhost:3000/widget`. L'installation PWA fonctionne sur `localhost` ; sinon HTTPS est requis.

## Voie C : fenêtre native sur le bureau (WPF + WebView2) : livrée, à valider sur Windows

Lot W-5 : [`windows/desktop-window/README.md`](windows/desktop-window/README.md) (installation pas à pas, liste de ce qui n'est pas validé) et [ADR-016, addendum 2](../../docs/ADR-016-DESKTOP-WIDGETS.md). Le code compile sous Linux, ses règles pures sont testées (`npm run test:windows-core`, 111 tests) ; l'affichage translucide, le placement sous les autres fenêtres et l'installation n'ont **jamais été exécutés sur Windows**. La PWA reste le repli.

## Voie native (Widget Board) : non livrée

Le widget Windows 11 natif (provider C# / MSIX / Adaptive Cards) n'a pas pu être construit ni validé depuis la VM Linux de l'agent. Ce qui est prêt pour le porter :

- `shared/` définit le comportement (états, cadence, limites de lignes, textes français, liens) ; le provider C# le reproduit ;
- `cards/*.json` donne la structure exacte des cartes à produire ;
- `SPIKE.md` donne la procédure et les critères de décision.

### Jeton pour le futur provider natif (pas nécessaire pour la PWA)

- Opération : `cockpit.read` uniquement, plus la liste explicite des projets à afficher. Une liste vide n'affiche rien.
- Durée : 60 jours visés, 90 maximum (règle serveur, ADR-015). Un jeton dédié par poste. Le provider avertit à J-14.
- Stockage : Credential Manager Windows, cible `VersatechOS/ApiAccessToken`. Jamais dans un fichier, le registre, une variable d'environnement, Git, un journal ou une ligne de commande.
- Émission : réservée à un `ADMIN`, depuis l'écran **Paramètres → Widget bureau Windows → Gérer le jeton** (`/parametres/widget`, lot W-6). Le jeton s'affiche une seule fois, avec l'adresse à coller dans le widget. Le script `npm run db:issue-api-token` reste limité aux bases `*_test`.
- Révocation (poste perdu) : `revokeApiAccessToken`, effet immédiat côté serveur.

## Commandes

| Commande | Effet |
| --- | --- |
| `npm test` | Inclut les tests de `apps/desktop-widgets/shared/` et `design/` |
| `npm run widgets:cards` | Régénère `cards/*.json` (à relancer après toute modification de `shared/`) |
| `npm run widgets:icons` | Régénère `public/widget/icon-*.png` et `glass-bg.png` |
| `npm run widgets:glass` | Régénère `src/components/widget/glass-tokens.generated.css` depuis `design/glass-tokens.ts` |

## Ce qui n'est pas testé

Voir le rapport de la PR. En résumé : aucune exécution sur Windows (installation PWA dans Edge, rendu dans le Widget Board, Credential Manager, MSIX, signature) ; la version 1.5 d'Adaptive Card et l'ouverture d'URL depuis une carte ne sont pas vérifiées contre le Widget Board réel.

Testé ici : logique partagée (63 tests), page `/widget` dans Chromium headless contre un faux `/api/v1/cockpit` (formats, hors ligne, 401, 403, vide, erreur, aucun en-tête `Authorization`), `next build`, redirection anonyme vers `/connexion?from=/widget`, manifeste et icônes servis sans session.
