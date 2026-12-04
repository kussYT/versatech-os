# VersaTech OS

CRM interne de VersaTech : application Next.js (App Router), Prisma 7 et PostgreSQL. PostgreSQL est la source de vérité métier. Les règles du projet sont dans [`AGENTS.md`](./AGENTS.md), [`.cursor/rules/`](./.cursor/rules) et [`docs/`](./docs) (voir [`docs/STATE.md`](./docs/STATE.md) pour l'état courant).

## Prérequis

- Node.js 22 (version utilisée par la CI) et npm.
- Une base PostgreSQL pour lancer l'application ou la partie « base » des tests.
- Un fichier `.env` créé à partir de [`.env.example`](./.env.example). Ne jamais committer `.env` ni de vrais identifiants.

## Démarrage local

```bash
npm ci
cp .env.example .env   # puis renseigner DATABASE_URL et AUTH_SECRET
npm run dev
```

L'application est servie sur [http://localhost:3000](http://localhost:3000). `npm ci` lance `prisma generate` via le script `postinstall`.

## Commandes de développement

| Commande | Effet |
| --- | --- |
| `npm run dev` | Serveur de développement Next.js. |
| `npm run lint` | ESLint (`eslint`). |
| `npm run typecheck` | `next typegen && tsc --noEmit`. |
| `npm test` | Suite de tests unitaires et de contrat (voir ci-dessous). |
| `npm run test:dates` | Uniquement `src/lib/dates.test.ts` (jours civils Europe/Paris). |
| `npm run build` / `npm start` | Build et serveur de production Next.js. |

Avant d'ouvrir une pull request, lancer `npm run lint`, `npm run typecheck` et `npm test`. C'est ce que fait la CI ([`.github/workflows/ci.yml`](./.github/workflows/ci.yml), job `lint, typecheck, test`).

## Lancer les tests

`npm test` exécute `tsx --conditions=react-server --test` sur une **liste explicite de fichiers** déclarée dans `package.json`, pas sur un glob. Un nouveau fichier `*.test.ts` n'est donc exécuté que s'il est ajouté à ce script.

Variables d'environnement utiles :

- `AUTH_SECRET` : requis par les tests de session et de chiffrement. En local, utiliser une valeur jetable d'au moins 32 caractères (par exemple `openssl rand -base64 32`).
- `DATABASE_URL` : requis par `src/lib/vos-api/postgres.test.ts`, qui exige une base nommée **`vos_api_v1_test`**. Sans cette base, les tests de contrat PostgreSQL de l'API v1 échouent (3 tests au dernier essai sans base) ; le reste de la suite ne touche pas à une base.

Exemple avec une base jetable en local :

```bash
createdb vos_api_v1_test
export DATABASE_URL="postgresql://<utilisateur>:<mot_de_passe>@localhost:5432/vos_api_v1_test"
export AUTH_SECRET="<valeur jetable>"
npx prisma migrate deploy   # uniquement sur cette base de test
npm test
```

La CI fait la même chose sur un conteneur `postgres:16` éphémère. Le nombre de tests change à chaque ajout : ne pas le recopier comme un fait, relancer `npm test`.

## Base de données et scripts Prisma

Les évolutions de schéma passent **uniquement** par des migrations Prisma. Les scripts suivants existent dans `package.json` :

`db:generate`, `db:migrate:deploy`, `db:migrate:dev`, `db:push:dev`, `db:seed`, `db:cleanup-demo`, `db:import-terrain-prospects`, `db:geocode-missing`, `db:set-admin-identity`, `db:set-dev-password`, `db:issue-api-token`, `db:revoke-api-token`, `db:studio`.

Ce ne sont pas des étapes de démarrage par défaut. Ne les lancer **jamais contre une base de production ou contenant de vraies données** (ALEX'CEPTION, prospects importés) :

- `prisma db push` (`db:push:dev`) est interdit sur une vraie base.
- `db:seed` est destructif : il refuse de tourner sans `ALLOW_DESTRUCTIVE_SEED=true`, qui ne doit jamais être activé sur une base réelle.
- `db:cleanup-demo`, `db:import-terrain-prospects` et `db:geocode-missing` sont protégés par leurs propres variables `ALLOW_*` (voir `.env.example`).

## Agents et garde-fous

Les agents Cursor travaillent par branche et pull request (l'identifiant du ticket, par exemple `VTOS-3`, figure dans le nom de la branche). Les hooks de [`.cursor/hooks.json`](./.cursor/hooks.json) bloquent notamment les push directs sur `main`, les merges directs depuis l'agent (`gh pr merge` sans `--auto`, `--admin`, API de merge) et la lecture de fichiers sensibles. Les agents peuvent seulement activer l'auto-merge (`gh pr merge <N> --auto --merge`), qui ne fusionne qu'une fois la CI et les reviews requises satisfaites.
