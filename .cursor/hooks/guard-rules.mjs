const SEPARATORS = /\s*(?:&&|\|\||;|\||\n)\s*/;
const WRAPPERS = new Set(["sudo", "command", "exec", "nohup", "time", "xargs", "env"]);

const SECRET_VARS =
  "AUTH_SECRET|AUTH_DEV_PASSWORD|DATABASE_URL|GITHUB_TOKEN|GOOGLE_CLIENT_SECRET|[A-Z0-9_]*(?:TOKEN|SECRET|PASSWORD|API_KEY)";

const SENSITIVE_FILE =
  /(^|[\s/'"=<>])(\.env(\.[\w.-]+)?|[\w.-]*\.pem|id_(rsa|ed25519|ecdsa)|\.npmrc|\.netrc|credentials(\.json)?)(?=$|[\s'";|&)<>])/;

function tokens(segment) {
  return segment.match(/"[^"]*"|'[^']*'|\S+/g)?.map((t) => t.replace(/^["']|["']$/g, "")) ?? [];
}

function stripWrappers(words) {
  let i = 0;
  while (i < words.length && (WRAPPERS.has(words[i]) || /^[A-Za-z_]\w*=/.test(words[i]))) i += 1;
  return words.slice(i);
}

function shortFlags(words) {
  return words.filter((w) => /^-[A-Za-z]+$/.test(w)).join("");
}

export function isAllowedEnvFile(path) {
  return /(^|[\\/])\.env\.example$/.test(path);
}

export function isSensitivePath(path) {
  if (isAllowedEnvFile(path)) return false;
  const normalized = path.replace(/\\/g, "/");
  return (
    /(^|\/)\.env(\.[\w.-]+)?$/.test(normalized) ||
    /\.pem$/.test(normalized) ||
    /(^|\/)id_(rsa|ed25519|ecdsa)(\.pub)?$/.test(normalized) ||
    /(^|\/)\.(ssh|aws|gnupg)\//.test(normalized) ||
    /(^|\/)\.(npmrc|netrc)$/.test(normalized)
  );
}

const GH_STRING_FLAGS = new Set(["-R", "--repo", "-b", "--body", "-F", "--body-file", "-t", "--subject", "--match-head-commit"]);

// Sépare les sous-commandes des options de gh ; la valeur d'une option à argument (ex. --body --auto) n'est jamais un flag.
function parseGhArgs(args) {
  const positionals = [];
  const flags = [];
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === "--") {
      positionals.push(...args.slice(i + 1));
      break;
    }
    if (arg.startsWith("-")) {
      flags.push(arg);
      if (GH_STRING_FLAGS.has(arg)) i += 1;
    } else {
      positionals.push(arg);
    }
  }
  return { positionals, flags };
}

function checkSegment(words) {
  const [cmd, ...rest] = stripWrappers(words);
  if (!cmd) return null;
  const flags = shortFlags(rest);

  if (cmd === "rm") {
    const recursive = /r/i.test(flags) || rest.includes("--recursive");
    const force = /f/.test(flags) || rest.includes("--force");
    if (recursive && force) return "rm -rf est interdit";
  }

  if (cmd === "git" && rest[0] === "push") {
    const args = rest.slice(1);
    if (args.some((a) => /^--force(-with-lease|-if-includes)?(=.*)?$/.test(a)) || /f/.test(shortFlags(args))) {
      return "git push --force est interdit";
    }
    if (args.some((a) => a.startsWith("+"))) return "git push d'un refspec forcé (+ref) est interdit";
    if (args.some((a) => /(^|:)(refs\/heads\/)?(main|master|production)$/.test(a))) {
      return "push direct sur main/master/production interdit : ouvrir une PR";
    }
    if (args.includes("--delete") || args.includes("-d")) return "suppression de branche distante interdite";
  }

  if (cmd === "gh") {
    const { positionals, flags } = parseGhArgs(rest);

    if (positionals[0] === "pr" && positionals[1] === "merge") {
      if (rest.some((a) => /^--admin(=|$)/.test(a))) return "gh pr merge --admin contourne les protections : interdit";
      if (flags.some((f) => /^--(auto|disable-auto)=/.test(f))) {
        return "gh pr merge : n'utiliser que --auto ou --disable-auto, sans valeur (--auto=false fusionne immédiatement)";
      }
      if (!flags.includes("--disable-auto") && !flags.includes("--auto")) {
        return "merge direct interdit : utiliser gh pr merge <N> --auto --merge (attend CI + reviews requises)";
      }
    }
    if (positionals[0] === "repo" && positionals[1] === "delete") return "suppression de dépôt interdite";
    if (positionals[0] === "api") {
      if (rest.some((a) => /\/(pulls\/\d+\/merge|merges)$/.test(a) || /mergePullRequest/.test(a))) {
        return "merge via l'API interdit : utiliser gh pr merge <N> --auto --merge";
      }
      const graphql = rest.some((a) => a === "graphql" || /\/graphql$/.test(a));
      if (graphql && rest.some((a) => /^--input(=|$)/.test(a) || /(^|=)@/.test(a))) {
        return "gh api graphql avec requête externe (--input, @fichier) interdit : le contenu ne peut pas être vérifié";
      }
    }
  }

  if (cmd === "vercel" && rest.some((a) => a === "--prod" || a === "--production")) {
    return "déploiement production interdit";
  }

  return null;
}

export function checkCommand(command) {
  if (typeof command !== "string") return "commande illisible";

  for (const segment of command.split(SEPARATORS)) {
    const reason = checkSegment(tokens(segment));
    if (reason) return reason;
  }

  if (/\bprisma\s+(db\s+push|migrate\s+(reset|deploy))\b/.test(command) || /\bdb:(push:dev|migrate:deploy)\b/.test(command)) {
    return "commande Prisma destructive ou production interdite (db push, migrate reset, migrate deploy)";
  }
  if (/\bmergePullRequest\b/.test(command)) return "merge via l'API GraphQL interdit : utiliser gh pr merge <N> --auto --merge";
  if (/\bALLOW_[A-Z_]+\s*=\s*["']?true\b/i.test(command)) return "flag ALLOW_* à true interdit";
  if (/\b(drop\s+(database|table|schema)|truncate\s+table)\b/i.test(command)) return "SQL destructif interdit";

  for (const match of command.matchAll(/postgres(?:ql)?:\/\/[^@\s'"]*@?([^/:\s'"?]+)/gi)) {
    if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(match[1].toLowerCase())) {
      return "base de données non locale interdite";
    }
  }

  if (SENSITIVE_FILE.test(command.replace(/\.env\.example/g, ""))) {
    return "accès aux secrets interdit (.env, clés, credentials)";
  }
  if (/(^|[\s;&|])(printenv|env)\s*($|[;&|>])/.test(command)) return "dump des variables d'environnement interdit";
  if (new RegExp(`\\$\\{?(${SECRET_VARS})\\}?`).test(command)) return "lecture d'une variable secrète interdite";
  if (/(^|[\s'"=/])~?\/?\.(ssh|aws|gnupg)\//.test(command)) return "accès aux secrets interdit (.ssh, .aws, .gnupg)";

  return null;
}
