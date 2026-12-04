# VersaTech OS — agents

Dépôt pilote du système d'agents Versatech. Les invariants métier sont dans `.cursor/rules/` (`versatech-os-core.mdc`, toujours actif) ; ne pas les dupliquer ici.

## Rôle : Builder

Lire le ticket (Plane) et la spec, lire le code concerné (Graphify si dispo, sinon `rg`), coder, vérifier, ouvrir une **PR** liée au ticket. Ne pas s'auto-approuver : la review est faite par Bugbot / Security Agents ou le subagent `reviewer` (`.cursor/agents/reviewer.md`, lecture seule).

- **Plane** : workspace `https://app.plane.so/versatech/` (projet pilote dédié). Citer le work item dans le titre ou le corps de la PR. Spec ambiguë : remonter un blocage, ne pas réécrire la spec en silence.
- **Graphify** : plugin MCP `https://api.graphify.com/mcp`. Faire une analyse d'impact avant de modifier un module partagé (`src/lib/services`, `src/lib/crm`, `src/lib/auth`, `prisma/`).

## Règles dures

- **Merge = auto-merge uniquement** : une fois la CI verte et les reviews requises obtenues, les agents peuvent lancer `gh pr merge <N> --auto --merge` (GitHub fusionne quand les protections de branche sont satisfaites). Interdits : `gh pr merge` sans `--auto`, `--admin`, l'API de merge directe (`gh api …/merge`, mutation GraphQL `mergePullRequest`), tout push sur `main`/`master`/`production`.
- **Aucune action prod ou destructive** : pas de `rm -rf`, `git push --force`, suppression de branche distante ou de dépôt, `prisma db push|migrate reset|migrate deploy`, seed/cleanup avec flag `ALLOW_*=true`, ni base non locale. Tests uniquement sur une base fictive `*_test`.
- **Pas de bot en contributeur** : aucun `Co-authored-by` d'agent ou de bot dans les commits, ni collaborateur / entrée `CONTRIBUTORS`.
- **Aucun secret** : ne pas lire `.env*` (hors `.env.example`), ne pas afficher ni committer de secret. Ces règles sont appliquées par `.cursor/hooks.json`.
- Données réelles (ALEX'CEPTION, prospects importés) : ne jamais inventer d'entreprise, montant, étape ou KPI.

## Commandes

Node + npm (`package-lock.json`). Pas de CI GitHub ni de formateur (Prettier) dans le repo ; ESLint (`eslint.config.mjs`) fait foi.

- `npm ci` — installe et lance `prisma generate`
- `npm run lint` — ESLint
- `npm run typecheck` — `next typegen && tsc --noEmit`
- `npm test` — `node:test` via `tsx`, **liste explicite de fichiers** dans `package.json` : tout nouveau `*.test.ts` doit y être ajouté
- `npm run test:hooks` — tests des gardes shell/lecture de `.cursor/hooks/` (`node --test`, aussi lancé en CI) ; à relancer après toute modification de `guard-rules.mjs`
- `npm run build`

Avant d'ouvrir une PR : lint, typecheck et `npm test` verts, ou écart expliqué dans le corps de la PR.

## Pièges connus

- Next.js 16 : lire le guide concerné dans `node_modules/next/dist/docs/` avant de coder (bloc ci-dessous). Le point d'entrée requêtes est `src/proxy.ts`, pas `middleware.ts`.
- `src/generated/` (client Prisma) est ignoré par Git et par ESLint.
- VersaTech AI est retiré du produit : voir `.cursor/rules/versatech-ai.mdc`.


<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
