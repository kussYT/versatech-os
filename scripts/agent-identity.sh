#!/usr/bin/env bash
# Aligne l'identité Git/GitHub des agents sur le compte kussYT.
#   scripts/agent-identity.sh        configure git (dépôt local) puis vérifie
#   scripts/agent-identity.sh check  vérifie seulement (code retour 1 si ≠ kussYT)
set -euo pipefail

EXPECTED_LOGIN="kussYT"
EXPECTED_ID="102167419"
EMAIL="${EXPECTED_ID}+${EXPECTED_LOGIN}@users.noreply.github.com"

if [[ "${1:-}" != "check" ]]; then
  git config --local user.name "$EXPECTED_LOGIN"
  git config --local user.email "$EMAIL"
  git config --local --unset user.signingkey 2>/dev/null || true
  git config --local commit.gpgsign false
fi

git_email="$(git config user.email || true)"
gh_login="$(gh api user --jq .login 2>/dev/null)" || gh_login="inconnu (token GitHub App ? /user refusé)"
ok=0

echo "git user.email : ${git_email}"
echo "gh api user    : ${gh_login}"

if [[ "$git_email" != "$EMAIL" ]]; then
  echo "KO: l'email git n'est pas ${EMAIL}" >&2
  ok=1
fi
if [[ "$gh_login" != "$EXPECTED_LOGIN" ]]; then
  echo "KO: gh est authentifié en '${gh_login}', pas ${EXPECTED_LOGIN}." >&2
  echo "    Ajouter le secret GH_TOKEN (PAT de ${EXPECTED_LOGIN}) : voir AGENTS.md § Identité GitHub." >&2
  ok=1
fi
exit "$ok"
