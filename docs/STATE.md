# État du sprint VersaTech OS — reprise VOS-03, 3 décembre 2026

## État

- La branche `sprint/vos-01-03` est dans `/home/marius/versatech-sprint/repo`. Les travaux de départ (`d10f037`, `4452a69`, `8162092`) se trouvent dans le bundle vérifié `/home/marius/versatech-sprint/versatech-8162092.bundle`. Le bundle `versatech-vos03-final.bundle` contient aussi cette reprise. Le dépôt d’origine est resté sur `refactor/v23-baseline`.
- **VOS-03 validé en local sur données fictives.** La création de tâche ne nécessitait aucune correction. Dans la fiche projet, les notes sont stockées dans `ProjectNote` et chargées par identifiant de projet. La migration est additive. L’historique d’entreprise continue de lire ses interactions existantes.
- Une revue indépendante a vérifié la migration, l’authentification de l’action, le filtrage des notes et la préservation des interactions. Les ajustements d’affichage de la date, de réinitialisation du brouillon entre projets et d’alerte de formulaire sont inclus.

## Vérifications et blocages

| Contrôle | Résultat |
| --- | --- |
| Deux connexions sur PostgreSQL 18, via Prisma | Verrou de la seconde connexion observé pendant la première transaction. Même ID pour la même demande, une tâche, un `task.created`. Même clé avec un autre contenu → `CONFLICT`. |
| Chromium sur Next.js et PostgreSQL locaux | Deux événements de soumission dans le même tour → une tâche et un journal. Après fermeture et réouverture, soumettre le même texte crée une nouvelle tâche. Une note créée sur A reste absente de B et l’historique d’entreprise affiche toujours sa note. |
| Migration d’une base de test existante | Une note d’entreprise insérée avant la migration reste accessible. La nouvelle note n’est lue que sur A. Les entrées sans acteur, sans projet existant ou avec un texte vide sont refusées. |
| Typecheck, lint, régression | `npm run typecheck` et ESLint ciblé passent. `npm test` réussit **547/547**. |
| RDV → Google Agenda | **24/24** tests locaux hors réseau (règles, mapping et schémas). L’OAuth, l’envoi et l’aller-retour avec Google restent non vérifiés faute de recette et d’agenda de test disponibles et autorisés pour cette reprise. |

Les scripts locaux `versatech-vos-concurrency.mjs`, `versatech-vos-note-upgrade.mjs` et `versatech-vos-run-browser.sh` ainsi que les journaux sont conservés à côté du clone. Aucun push, merge, déploiement, accès production ou ticket publié.

## Trois prochaines actions proposées

1. Rejouer la migration additive VOS-03 sur une recette autorisée et vérifier la création, la lecture et l’historique avec deux projets fictifs du même client.
2. Ouvrir séparément VOS-04 « Aujourd’hui » lorsque le sprint reprendra. Partir de la page d’accueil et tester une tâche projet due, la distinction RDV/visite terrain et les frontières du jour de Paris.
3. Quand une recette et un agenda de test seront autorisés, créer puis modifier un RDV fictif et vérifier qu’un seul événement Google est conservé.
