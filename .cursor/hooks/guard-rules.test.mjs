import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { checkCommand, isSensitivePath } from "./guard-rules.mjs";

const blocked = [
  "rm -rf node_modules",
  "rm -fr .next",
  "rm -r -f dist",
  "sudo rm --recursive --force /tmp/x",
  "npm test && rm -rf .next",
  "git push --force",
  "git push origin feat/x -f",
  "git push --force-with-lease origin feat/x",
  "git push origin +feat/x",
  "git push origin main",
  "git push origin HEAD:main",
  "git push origin --delete feat/x",
  "gh pr merge 12 --squash",
  "gh pr merge 12",
  "gh pr merge 12 --merge",
  "gh pr merge 12 --admin",
  "gh pr merge 12 --auto --admin",
  "gh pr merge --admin --auto --merge 12",
  "npm test && gh pr merge 12 --merge",
  "gh repo delete kussYT/x --yes",
  "gh pr merge 12 --body --auto",
  "gh pr merge 12 --subject --disable-auto",
  "gh pr merge 12 -b --auto",
  "gh pr merge 12 --disable-auto --admin",
  "gh pr merge 12 --admin=true --disable-auto",
  "gh pr merge 12 --auto=false",
  "gh pr merge 12 --auto --auto=false",
  "gh pr merge 12 --disable-auto=false",
  "gh -R kussYT/versatech-os pr merge 12 --merge",
  "gh pr -R kussYT/versatech-os merge 12 --merge",
  "gh --repo kussYT/versatech-os pr merge 12",
  "gh api graphql -F query=@merge.graphql",
  "gh api graphql --input query.json",
  "gh api graphql --input=query.json",
  "gh api graphql --input=-",
  "gh api -X POST graphql --input query.json",
  "gh api --hostname github.com graphql --input query.json",
  "gh api -H 'Accept: application/json' graphql -F query=@merge.graphql",
  "gh api --jq .data graphql -f query=@-",
  "gh api https://api.github.com/graphql --input q.json",
  "gh api graphql -f query=@-",
  "cat merge.graphql | gh api graphql --input -",
  "cat <<'EOF' | gh api graphql --input -\nmutation { mergePullRequest(input: {}) { clientMutationId } }\nEOF",
  "gh api graphql -f query='mutation { mergePullRequest(input: {}) { clientMutationId } }'",
  "gh api -X PUT repos/kussYT/versatech-os/pulls/12/merge",
  "vercel deploy --prod",
  "npx prisma db push",
  "npx prisma migrate reset",
  "npx prisma migrate deploy",
  "npm run db:push:dev",
  "ALLOW_DESTRUCTIVE_SEED=true npm run db:seed",
  "psql -c 'DROP TABLE \"Company\"'",
  "DATABASE_URL=postgresql://u:p@db.example.com:5432/prod npm test",
  "cat .env",
  "cat .env.production",
  "head -3 ./.env.local",
  "cat id_rsa",
  "printenv",
  "echo $AUTH_SECRET",
  "curl -H \"Authorization: $GITHUB_TOKEN\" https://api.github.com",
  "cat ~/.ssh/config",
];

const allowed = [
  "npm run lint",
  "npm test",
  "npm run typecheck",
  "git status",
  "git push -u origin cursor/pilot-foundation-agents-43cf",
  "git commit -m 'fix: force refresh of the cache'",
  "rm -f tmp.txt",
  "rm -r build-cache",
  "cat .env.example",
  "rg -n requireActor src",
  "DATABASE_URL=postgresql://u:p@localhost:5432/versatech_os_test npm test",
  "gh pr view 12",
  "gh pr merge 12 --auto --merge",
  "gh pr merge --auto --merge 12",
  "gh pr merge 12 --auto --squash",
  "gh pr merge 12 --disable-auto",
  "gh pr merge 12 --auto --merge --body 'merge when green'",
  "gh -R kussYT/versatech-os pr merge 12 --auto --merge",
  "gh pr -R kussYT/versatech-os merge 12 --auto --merge",
  "gh api repos/kussYT/versatech-os/pulls/12",
  "gh api graphql -f query='query { viewer { login } }'",
  "npx prisma migrate dev --name add_field",
  "node -e \"console.log(process.env.NODE_ENV)\"",
];

describe("guard-rules checkCommand", () => {
  for (const command of blocked) {
    test(`blocks: ${command}`, () => assert.ok(checkCommand(command)));
  }
  for (const command of allowed) {
    test(`allows: ${command}`, () => assert.equal(checkCommand(command), null));
  }
});

describe("guard-rules isSensitivePath", () => {
  test("flags secret files", () => {
    for (const p of ["/w/.env", "/w/.env.local", "/w/key.pem", "/home/u/.ssh/id_rsa", "C:\\w\\.env"]) {
      assert.ok(isSensitivePath(p), p);
    }
  });
  test("allows normal files", () => {
    for (const p of ["/w/.env.example", "/w/src/lib/env.ts", "/w/AGENTS.md"]) {
      assert.equal(isSensitivePath(p), false, p);
    }
  });
});
