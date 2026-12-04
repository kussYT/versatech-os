import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { SignJWT } from "jose";
import { SESSION_TTL_SECONDS } from "./config";
import { AUTH_REQUIRED_RESULT, actorOrUnauthorized } from "./guard";
import {
  anonymousVosApiShouldReject,
  isHealthPath,
  isLoginPath,
  isPublicPath,
  isVosApiPath,
  isWidgetHostPath,
  isWidgetPath,
  safeRedirectPath,
  unauthenticatedEntry,
} from "./paths";
import { hashPassword, verifyPassword } from "./password";
import {
  consumeLoginAttempt,
  loginAttemptKey,
  resetLoginAttempts,
} from "./rate-limit";
import { isCurrentSessionVersion } from "./session-version";
import { createSessionToken, verifySessionToken } from "./token";
import { loginSchema } from "../validations/auth";

const SECRET = "unit-test-secret-at-least-32-characters-long";

describe("password hashing", () => {
  test("hashes and verifies a password without storing plaintext", async () => {
    const password = "versatech-dev-local";
    const hash = await hashPassword(password);

    assert.notEqual(hash, password);
    assert.match(hash, /^scrypt\$/);
    assert.equal(await verifyPassword(password, hash), true);
    assert.equal(await verifyPassword("wrong-password", hash), false);
  });

  test("rejects a malformed hash", async () => {
    assert.equal(await verifyPassword("anything", "plaintext"), false);
    assert.equal(await verifyPassword("anything", ""), false);
  });
});

describe("session token", () => {
  test("uses a 24-hour TTL", () => {
    assert.equal(SESSION_TTL_SECONDS, 60 * 60 * 24);
  });
  test("round-trips a user id and sessionVersion", async () => {
    const token = await createSessionToken("user_abc", 3, SECRET, 60);
    const payload = await verifySessionToken(token, SECRET);
    assert.deepEqual(payload, { sub: "user_abc", sessionVersion: 3 });
  });

  test("rejects a tampered token", async () => {
    const token = await createSessionToken("user_abc", 0, SECRET, 60);
    const tampered = `${token.slice(0, -4)}xxxx`;
    assert.equal(await verifySessionToken(tampered, SECRET), null);
  });

  test("rejects a token signed with another secret", async () => {
    const token = await createSessionToken("user_abc", 0, SECRET, 60);
    assert.equal(
      await verifySessionToken(token, "another-secret-at-least-32-characters!!"),
      null,
    );
  });

  test("rejects an expired token", async () => {
    const expired = await new SignJWT({ sv: 0 })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("user_abc")
      .setIssuedAt(Math.floor(Date.now() / 1000) - 120)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(new TextEncoder().encode(SECRET));

    assert.equal(await verifySessionToken(expired, SECRET), null);
  });

  test("rejects a token without sessionVersion", async () => {
    const legacy = await new SignJWT({ sub: "user_abc" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("user_abc")
      .setIssuedAt()
      .setExpirationTime("60s")
      .sign(new TextEncoder().encode(SECRET));

    assert.equal(await verifySessionToken(legacy, SECRET), null);
  });

  test("rejects an empty token", async () => {
    assert.equal(await verifySessionToken("", SECRET), null);
  });
});

describe("sessionVersion revocation", () => {
  test("a bumped stored version invalidates the previous JWT claim", async () => {
    const token = await createSessionToken("user_abc", 0, SECRET, 60);
    const payload = await verifySessionToken(token, SECRET);
    assert.ok(payload);
    assert.equal(isCurrentSessionVersion(payload.sessionVersion, 0), true);
    assert.equal(isCurrentSessionVersion(payload.sessionVersion, 1), false);
  });
});

describe("public paths and redirects", () => {
  test("only login and health are public", () => {
    assert.equal(isPublicPath("/connexion"), true);
    assert.equal(isLoginPath("/connexion"), true);
    assert.equal(isPublicPath("/connexion/reset"), true);
    assert.equal(isPublicPath("/api/health"), true);
    assert.equal(isHealthPath("/api/health"), true);
    assert.equal(isLoginPath("/api/health"), false);
    assert.equal(isPublicPath("/"), false);
    assert.equal(isPublicPath("/entreprises"), false);
    assert.equal(isPublicPath("/projets/abc"), false);
    assert.equal(isPublicPath("/api/other"), false);
    assert.equal(isPublicPath("/api/ai"), false);
    assert.equal(isPublicPath("/api/ai/chat"), false);
    assert.equal(isPublicPath("/api/ai/actions/confirm"), false);
    assert.equal(isPublicPath("/api/v1"), false);
    assert.equal(isPublicPath("/api/v1/today"), false);
    assert.equal(isPublicPath("/api/v1/projects/search"), false);
    assert.equal(isVosApiPath("/api/v1"), true);
    assert.equal(isVosApiPath("/api/v1/today"), true);
    assert.equal(isVosApiPath("/api/v1/projects/proj/tasks"), true);
    assert.equal(isVosApiPath("/api/v10"), false);
    assert.equal(isVosApiPath("/api/ai"), false);
    assert.equal(unauthenticatedEntry("/api/health"), "allow");
    assert.equal(unauthenticatedEntry("/connexion"), "allow");
    assert.equal(unauthenticatedEntry("/api/v1/today"), "vos-api");
    assert.equal(unauthenticatedEntry("/api/v1/projects/search"), "vos-api");
    assert.equal(unauthenticatedEntry("/"), "login");
    assert.equal(unauthenticatedEntry("/api/ai"), "login");
    assert.equal(unauthenticatedEntry("/api/ai/chat"), "login");
    assert.equal(anonymousVosApiShouldReject("/api/v1/today", null), true);
    assert.equal(anonymousVosApiShouldReject("/api/v1/today", "Bearer vos_example"), false);
    assert.equal(anonymousVosApiShouldReject("/", null), false);
    assert.equal(anonymousVosApiShouldReject("/api/ai", "Bearer vos_example"), false);
  });

  test("blocks open redirects", () => {
    assert.equal(safeRedirectPath(null), "/");
    assert.equal(safeRedirectPath("/pipeline"), "/pipeline");
    assert.equal(safeRedirectPath("//evil.example"), "/");
    assert.equal(safeRedirectPath("https://evil.example"), "/");
    assert.equal(safeRedirectPath("/connexion"), "/");
    assert.equal(safeRedirectPath("/api/health"), "/");
    assert.equal(safeRedirectPath("/entreprises?x=1"), "/entreprises?x=1");
  });
});

describe("widget path (VTOS-17)", () => {
  test("/widget est reconnu mais reste protégé par la session", () => {
    assert.equal(isWidgetPath("/widget"), true);
    assert.equal(isWidgetPath("/widget/manifest.webmanifest"), true);
    assert.equal(isWidgetPath("/widgets"), false);
    assert.equal(isWidgetPath("/api/v1/cockpit"), false);
    assert.equal(isPublicPath("/widget"), false);
    assert.equal(unauthenticatedEntry("/widget"), "login");
    assert.equal(safeRedirectPath("/widget"), "/widget");
  });
});

describe("widget host path (W-5)", () => {
  test("seule la coquille /widget/host est accessible sans session ; ni /widget ni l'API ne le deviennent", () => {
    assert.equal(isWidgetHostPath("/widget/host"), true);
    assert.equal(isWidgetHostPath("/widget/host/"), true);
    assert.equal(isWidgetPath("/widget/host"), true);
    assert.equal(unauthenticatedEntry("/widget/host"), "allow");
    assert.equal(isPublicPath("/widget/host"), false);
    assert.equal(isWidgetHostPath("/widget"), false);
    assert.equal(isWidgetHostPath("/widget/host/autre"), false);
    assert.equal(isWidgetHostPath("/widget/hostile"), false);
    assert.equal(isWidgetHostPath("/api/widget/host"), false);
    assert.equal(unauthenticatedEntry("/widget"), "login");
    assert.equal(unauthenticatedEntry("/widget/manifest.webmanifest"), "login");
    assert.equal(unauthenticatedEntry("/api/v1/cockpit"), "vos-api");
    assert.equal(unauthenticatedEntry("/api/ai"), "login");
    assert.equal(isPublicPath("/api/ai"), false);
    assert.equal(safeRedirectPath("/widget/host"), "/widget/host");
  });
});

describe("authenticated vs unauthenticated actor guard", () => {
  const actor = {
    id: "user_1",
    name: "Camille Durand",
    email: "camille.durand@versatech.example",
    role: "ADMIN" as const,
  };

  test("returns the actor when authenticated", () => {
    const result = actorOrUnauthorized(actor);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.actor.id, "user_1");
    }
  });

  test("returns AUTH_REQUIRED_RESULT when unauthenticated", () => {
    const result = actorOrUnauthorized(null);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.deepEqual(result.result, AUTH_REQUIRED_RESULT);
      assert.equal(result.result.message, "Authentification requise.");
    }
  });
});

describe("login rate limit", () => {
  test("blocks after too many attempts for the same email and ip", () => {
    const key = loginAttemptKey("camille.durand@versatech.example", "127.0.0.1");
    resetLoginAttempts(key);

    for (let index = 0; index < 8; index += 1) {
      assert.equal(consumeLoginAttempt(key).allowed, true);
    }

    assert.equal(consumeLoginAttempt(key).allowed, false);
    resetLoginAttempts(key);
    assert.equal(consumeLoginAttempt(key).allowed, true);
  });
});

describe("login schema", () => {
  test("normalizes email and requires a password", () => {
    const parsed = loginSchema.safeParse({
      email: "  Camille.Durand@Versatech.example ",
      password: "versatech-dev-local",
      from: "/pipeline",
    });

    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.email, "camille.durand@versatech.example");
    }

    const missing = loginSchema.safeParse({
      email: "not-an-email",
      password: "",
    });
    assert.equal(missing.success, false);
  });
});
