VERSATECH OS — DÉPLOIEMENT & EXPLOITATION

ENVIRONNEMENTS
Local : WSL.
Preview/Staging : recommandé avant production.
Production : application privée HTTPS + PostgreSQL managé ou sécurisé.

GIT
Branches simples.
main = stable.
Feature branches pour changements significatifs.
Commits conventionnels recommandés : feat, fix, docs, chore, refactor, test.

CI/CD
- lint ;
- typecheck ;
- tests ;
- build ;
- migration contrôlée ;
- déploiement.

DATABASE
Migrations Prisma versionnées.
Sauvegarde automatique production.
Tester périodiquement la restauration.
Ne jamais exécuter une migration destructive sans backup/revue.

VERSATECH AI / OLLAMA
Ollama tourne sur le même VPS que Next.js, en boucle locale uniquement :
- `VERSATECH_AI_PROVIDER=ollama`
- `VERSATECH_AI_MODEL=qwen3:1.7b`
- `OLLAMA_BASE_URL=http://127.0.0.1:11434`
Ne pas ajouter de route Caddy vers le port 11434. Ne pas ouvrir UFW 11434. L'app Next parle à Ollama en interne ; le navigateur n'atteint jamais Ollama.
Modèle volontairement petit (1.7b) : 2 vCPU / 4 Go RAM avec PostgreSQL, Caddy, Docker et SearXNG déjà présents. Ne pas précharger plusieurs modèles. Pas de second serveur d'inférence.
OPENAI_API_KEY n'est pas requis. Ne pas basculer silencieusement vers un LLM payant si Ollama est mal configuré.

SECRETS
Gérés par plateforme de déploiement, jamais dans Git.

MONITORING
- disponibilité ;
- erreurs serveur ;
- erreurs intégrations ;
- latence ;
- santé BDD ;
- synchronisations échouées.

MONITORING DES SITES CLIENTS (VTOS-14)
Worker asynchrone, hors rendu SSR : `npm run monitoring:websites` (tsx, lit `DATABASE_URL`).
- Planifier toutes les 10 à 15 min (cron / timer systemd / tâche planifiée) ; une exécution = au plus `MONITORING_MAX_SITES` sites (défaut 50), `MONITORING_CONCURRENCY` en parallèle (défaut 4), `MONITORING_MAX_RUN_SECONDS` (défaut 240) ; un site déjà contrôlé depuis moins de `MONITORING_MIN_INTERVAL_MINUTES` (défaut 10) est ignoré.
- Cibles : sites « En développement », « En ligne » et « En maintenance » ayant une URL (statut = `buildWebsiteStatus`). Les préprod / preview sont inclus sans forcer un statut LIVE.
- Contrôle : GET sans corps lu, délai global 8 s, 3 redirections max, un seul retry si DOWN. UP = réponse < 500 ; DOWN = 5xx, timeout, DNS inexistant, connexion refusée.
- Anti-SSRF : http(s) uniquement, ports 80/443, pas d'identifiants dans l'URL, hôtes internes et adresses privées/loopback/link-local/métadonnées refusés (URL, résolution DNS et chaque redirection), connexion épinglée sur l'adresse validée. URL refusée = `UNKNOWN` (`blocked_url`), jamais d'incident.
- Alertes : DOWN, et SSL invalide/expiré/expirant sous 14 jours civils (Europe/Paris), sur `/sites` et `/`. Incidents dans `WebsiteIncident`, journal `ActivityLog` (`website.incident_opened|resolved`, acteur système).
- Tables `WebsiteCheck` / `WebsiteIncident` : additives, sans purge automatique (prévoir une rétention si le volume le justifie). La migration doit être appliquée avant le premier lancement ; sans elle les pages dégradent en « Non vérifié » sans erreur.

MAINTENANCE
Mettre dépendances à jour régulièrement, sans auto-upgrade aveugle.
Changelog pour évolutions significatives.

DOMAINE
Prévoir sous-domaine privé type app/office/os de VersaTech uniquement au moment du déploiement. Nom final à valider.

PWA
Option future utile pour accès mobile rapide ; ne doit pas bloquer le MVP.
