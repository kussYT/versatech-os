# État du sprint VersaTech OS — 3 décembre 2026

## État

- **VOS-01** — Copie de départ propre sur `refactor/v23-baseline` (`69e9446`), un commit devant `main` (`bb60b38`). La PR [#11](https://github.com/kussYT/versatech-os/pull/11) est ouverte en brouillon avec les mêmes révisions. Le parcours RDV a été relu de la transaction CRM à l'appel Agenda. Les tests existants couvrent notamment l'éligibilité des RDV, le mapping Europe/Paris et le passage de création à mise à jour après stockage de l'identifiant Google.
- **VOS-02** — Réalisé dans `d10f037`. Ctrl+K trouve aussi les projets à partir du nom de leur client. Le service de lecture renvoie zéro, un ou plusieurs candidats. En cas d'ambiguïté, le choix reste explicite. Revue indépendante terminée.
- **VOS-03, création de tâche** — Réalisée dans `4452a69`. Le formulaire réutilise la même clé de requête tant qu'il reste ouvert. La clé primaire de la tâche est dérivée de l'acteur et de la clé de requête. La tâche et le journal sont écrits dans une transaction. Une relance avec la même clé et le même contenu renvoie le même identifiant. Un contenu différent avec cette clé déclenche un conflit. La réouverture du formulaire démarre une nouvelle requête. Cette approche utilise le schéma existant.
- Le sprint est dans le clone local `/tmp/versatech-vos-sprint` sur `sprint/vos-01-03`. La protection du dossier Git partagé empêchait d'y créer un worktree.

## Vérifications et blocages

| Niveau | Résultat |
| --- | --- |
| Testé localement | Suite de départ 541/541, suite finale 547/547, Agenda 24/24, recherche et tâches 39/39. `npm run typecheck` passe avec le client Prisma de la baseline copié dans le clone. |
| Testé avec Prisma et PostgreSQL embarqué (PGlite) | Migrations de la baseline appliquées en mémoire et données fictives. Recherche par nom ou client avec zéro, un ou plusieurs résultats. Deux appels séquentiels de création renvoient le même identifiant, avec une seule tâche et un seul journal. Le contenu différent est refusé avec la même clé. |
| Simulé | Tests ciblés avec magasins fictifs pour la recherche et la relance d'une tâche. |
| Non vérifié | OAuth, envoi Agenda et écran de création de tâche en navigateur. Relances réellement concurrentes sur deux connexions PostgreSQL. |

Le lanceur `npm test` échoue sur le socket IPC de tsx. Les mêmes fichiers ont tourné avec `node --import tsx --conditions=react-server --test --experimental-test-isolation=none` et un binaire Linux esbuild 0.28.2 déjà présent. La génération Prisma depuis ce clone a tenté de télécharger un moteur Linux indisponible. Le serveur PostgreSQL natif de test a échoué à l'ouverture des sockets Unix et TCP locaux. Aucun accès Google ou production, envoi, push, merge, déploiement ou ticket publié.

## Trois prochaines actions proposées dans Plane

1. **VOS-01 — Terminer la vérification Agenda en recette autorisée.** Tester le push désactivé puis activé avec un compte dédié et un RDV fictif. Modifier le RDV et vérifier la mise à jour du même événement Google.
2. **VOS-03 — Notes et tâches sur un projet identifié.** Vérifier les relances concurrentes sur deux connexions, puis la relance depuis le formulaire. Le test doit produire un seul `task.created` et une seule tâche pour la même clé. Pour les notes, définir le rattachement au projet, ajouter et lister ses notes, puis vérifier l'isolation entre deux projets du même client et la conservation des notes historiques d'entreprise.
3. **VOS-04 — Vérifier Aujourd'hui sur des données fictives.** Partir de la page d'accueil et de `loadDashboardHome`. Vérifier une tâche projet ouverte arrivée à échéance, un RDV et une visite terrain comptés séparément, les frontières du jour civil Europe/Paris au changement d'heure et une journée vide.
