import { env } from "cloudflare:workers";
import { AuthState, ErrorBody, MeResponse, MySignIn, SignedIn } from "@recipeflare/schema";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { SESSION_DAYS } from "../src/auth/session";
import type { AppEnv } from "../src/auth/types";
import { SETUP_SECRET_MIN } from "../src/routes/auth";
import { countingDatabase } from "./helpers";
import { FLAG, newSoftPasskey, type SoftPasskey, softAssert, softRegister } from "./softPasskey";

const APP = "https://recipeflare.test";
const RP = "recipeflare.test";
const SECRET = "a-setup-secret-long-enough-for-the-check";

type Bindings = AppEnv["Bindings"];

/** Every auth setting stated here; nothing from a developer's own `.dev.vars`. */
function settings(overrides: Partial<Bindings> = {}): Bindings {
  return {
    ...env,
    AUTH_PROVIDERS: "session",
    AUTH_MODE: undefined,
    DEV_MEMBER_EMAIL: undefined,
    AUTH_AUTO_ENROLL: undefined,
    ACCESS_TEAM_DOMAIN: undefined,
    ACCESS_AUD: undefined,
    SETUP_SECRET: SECRET,
    ...overrides,
  } as Bindings;
}

// The rate limit counts by address across the file, so each test comes from its own.
let addresses = 0;
let address = "";

beforeEach(async () => {
  addresses += 1;
  address = `192.0.2.${addresses}`;
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions"),
    env.DB.prepare("DELETE FROM passkeys"),
    env.DB.prepare("DELETE FROM auth_challenges"),
    env.DB.prepare("DELETE FROM import_jobs"),
    env.DB.prepare("DELETE FROM members"),
    env.DB.prepare("DELETE FROM household"),
  ]);
});

type Call = {
  body?: unknown;
  cookie?: string;
  bindings?: Bindings;
  origin?: string;
  headers?: Record<string, string>;
  /** Where the app is: production's kind of address unless said. */
  base?: string;
};

async function call(method: string, path: string, options: Call = {}): Promise<Response> {
  const app = createApp();
  const headers: Record<string, string> = {
    "CF-Connecting-IP": address,
    // As a browser sends it from the app's own page; the write check asks for it.
    "Sec-Fetch-Site": "same-origin",
    "User-Agent":
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
    ...options.headers,
  };
  if (options.cookie) {
    headers.Cookie = options.cookie;
  }
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  return app.fetch(
    new Request(`${options.base ?? APP}/api/v1${path}`, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    }),
    options.bindings ?? settings(),
  );
}

/** The `name=value` part of the session cookie an answer set. */
function sessionOf(response: Response): string {
  const set = response.headers.get("Set-Cookie") ?? "";
  const pair = set.split(";")[0] ?? "";
  expect(pair.startsWith("__Host-recipeflare=")).toBe(true);
  return pair;
}

async function challengeFrom(response: Response): Promise<string> {
  expect(response.status).toBe(200);
  const options = (await response.json()) as { challenge: string };
  return options.challenge;
}

/** Sets up an empty install: its first owner, with a passkey. Answers with the session cookie. */
async function setUp(passkey: SoftPasskey, name = "Ada"): Promise<string> {
  const challenge = await challengeFrom(
    await call("POST", "/auth/setup/options", { body: { secret: SECRET, name } }),
  );
  const answer = await softRegister(passkey, { challenge, origin: APP, rpId: RP });
  const response = await call("POST", "/auth/setup", { body: { secret: SECRET, name, answer } });
  expect(response.status).toBe(200);
  return sessionOf(response);
}

async function signIn(passkey: SoftPasskey, ceremony: { origin?: string; flags?: number } = {}) {
  const challenge = await challengeFrom(await call("POST", "/auth/sign-in/options"));
  const answer = await softAssert(passkey, {
    challenge,
    origin: ceremony.origin ?? APP,
    rpId: RP,
    flags: ceremony.flags,
  });
  return call("POST", "/auth/sign-in", { body: { answer } });
}

async function me(cookie: string) {
  return call("GET", "/me", { cookie });
}

async function codeOf(response: Response): Promise<string> {
  return ErrorBody.parse(await response.json()).error.code;
}

describe("an install that has not turned passkeys on", () => {
  const accessOnly = () => settings({ AUTH_PROVIDERS: undefined });

  it("says so, and answers none of the sign-in routes", async () => {
    const state = AuthState.parse(
      await (await call("GET", "/auth/state", { bindings: accessOnly() })).json(),
    );
    expect(state.passkeys).toBe(false);
    for (const path of ["/auth/sign-in/options", "/auth/setup/options"]) {
      const response = await call("POST", path, {
        bindings: accessOnly(),
        body: { secret: SECRET, name: "Ada" },
      });
      expect(response.status).toBe(404);
    }
  });

  it("still reaches Access's own route under /auth", async () => {
    // No Access token: refused by the member check, not answered 404 by the sign-in routes.
    const response = await call("GET", "/auth/refresh?return=/", { bindings: accessOnly() });
    expect(response.status).toBe(401);
  });

  it("does not read a session cookie", async () => {
    const passkey = await newSoftPasskey();
    const cookie = await setUp(passkey);
    const response = await call("GET", "/me", { cookie, bindings: accessOnly() });
    expect(response.status).toBe(401);
    expect(await codeOf(response)).toBe("unauthenticated");
  });
});

describe("setting up an empty install", () => {
  it("says it needs setting up, and has nobody signed in", async () => {
    const state = AuthState.parse(await (await call("GET", "/auth/state")).json());
    expect(state).toEqual({ passkeys: true, needsSetup: true, setupSecret: true });
    expect((await call("GET", "/me")).status).toBe(401);
  });

  it("makes the first owner and the household, signed in with a passkey", async () => {
    const cookie = await setUp(await newSoftPasskey(), "Ada");
    const member = MeResponse.parse(await (await me(cookie)).json()).member;
    expect(member).toMatchObject({ displayName: "Ada", role: "owner", email: null });
    const household = await env.DB.prepare("SELECT COUNT(*) AS n FROM household").first<{
      n: number;
    }>();
    expect(household?.n).toBe(1);
    const state = AuthState.parse(await (await call("GET", "/auth/state")).json());
    expect(state.needsSetup).toBe(false);
  });

  it("sets the cookie HttpOnly, Secure, SameSite=Lax, for the session's length", async () => {
    const passkey = await newSoftPasskey();
    const challenge = await challengeFrom(
      await call("POST", "/auth/setup/options", { body: { secret: SECRET, name: "Ada" } }),
    );
    const answer = await softRegister(passkey, { challenge, origin: APP, rpId: RP });
    const response = await call("POST", "/auth/setup", {
      body: { secret: SECRET, name: "Ada", answer },
    });
    const set = response.headers.get("Set-Cookie") ?? "";
    expect(set).toMatch(/^__Host-recipeflare=[A-Za-z0-9_-]{43};/);
    expect(set).toContain("Path=/");
    expect(set).toContain("HttpOnly");
    expect(set).toContain("Secure");
    expect(set).toContain("SameSite=Lax");
    expect(set).toContain(`Max-Age=${SESSION_DAYS * 24 * 60 * 60}`);
  });

  it("keeps only the token's hash", async () => {
    const cookie = await setUp(await newSoftPasskey());
    const token = cookie.split("=")[1] ?? "";
    const rows = await env.DB.prepare("SELECT token_hash FROM sessions").all<{
      token_hash: string;
    }>();
    expect(rows.results).toHaveLength(1);
    expect(rows.results[0]?.token_hash).not.toBe(token);
    expect(rows.results[0]?.token_hash).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("refuses a wrong secret, and says when none is set", async () => {
    const wrong = await call("POST", "/auth/setup/options", {
      body: { secret: "not-the-secret-not-the-secret", name: "Ada" },
    });
    expect(wrong.status).toBe(403);
    expect(await codeOf(wrong)).toBe("wrong_secret");

    for (const secret of [undefined, "", "x".repeat(SETUP_SECRET_MIN - 1)]) {
      const none = await call("POST", "/auth/setup/options", {
        bindings: settings({ SETUP_SECRET: secret }),
        body: { secret: "anything", name: "Ada" },
      });
      expect(none.status).toBe(503);
      expect(await codeOf(none)).toBe("setup_not_configured");
    }
    const state = AuthState.parse(
      await (await call("GET", "/auth/state", { bindings: settings({ SETUP_SECRET: "" }) })).json(),
    );
    expect(state.setupSecret).toBe(false);
  });

  it("asks for a name on an empty install", async () => {
    const response = await call("POST", "/auth/setup/options", { body: { secret: SECRET } });
    expect(response.status).toBe(400);
    expect(await codeOf(response)).toBe("name_needed");
  });

  it("refuses the finish with a wrong secret, and spends nothing", async () => {
    const passkey = await newSoftPasskey();
    const challenge = await challengeFrom(
      await call("POST", "/auth/setup/options", { body: { secret: SECRET, name: "Ada" } }),
    );
    const answer = await softRegister(passkey, { challenge, origin: APP, rpId: RP });
    const wrong = await call("POST", "/auth/setup", {
      body: { secret: "not-the-secret-not-the-secret", name: "Ada", answer },
    });
    expect(wrong.status).toBe(403);
    const members = await env.DB.prepare("SELECT COUNT(*) AS n FROM members").first<{
      n: number;
    }>();
    expect(members?.n).toBe(0);
  });

  it("gives the owner a new passkey once set up, and never makes another member", async () => {
    await setUp(await newSoftPasskey(), "Ada");
    const lost = await newSoftPasskey();
    const challenge = await challengeFrom(
      await call("POST", "/auth/setup/options", { body: { secret: SECRET, name: "Mallory" } }),
    );
    const answer = await softRegister(lost, { challenge, origin: APP, rpId: RP });
    const response = await call("POST", "/auth/setup", {
      body: { secret: SECRET, name: "Mallory", answer },
    });
    expect(response.status).toBe(200);
    const member = SignedIn.parse(await response.json()).member;
    expect(member).toMatchObject({ displayName: "Ada", role: "owner" });
    const counts = await env.DB.prepare(
      "SELECT (SELECT COUNT(*) FROM members) AS members, (SELECT COUNT(*) FROM passkeys) AS passkeys",
    ).first<{ members: number; passkeys: number }>();
    expect(counts).toEqual({ members: 1, passkeys: 2 });
    // The new passkey signs in.
    expect((await signIn(lost)).status).toBe(200);
  });

  it("refuses a second setup that began while the install was empty", async () => {
    const first = await newSoftPasskey();
    const second = await newSoftPasskey();
    const challengeOne = await challengeFrom(
      await call("POST", "/auth/setup/options", { body: { secret: SECRET, name: "Ada" } }),
    );
    const challengeTwo = await challengeFrom(
      await call("POST", "/auth/setup/options", { body: { secret: SECRET, name: "Eve" } }),
    );
    const one = await call("POST", "/auth/setup", {
      body: {
        secret: SECRET,
        name: "Ada",
        answer: await softRegister(first, { challenge: challengeOne, origin: APP, rpId: RP }),
      },
    });
    expect(one.status).toBe(200);
    const two = await call("POST", "/auth/setup", {
      body: {
        secret: SECRET,
        name: "Eve",
        answer: await softRegister(second, { challenge: challengeTwo, origin: APP, rpId: RP }),
      },
    });
    expect(two.status).toBe(409);
    expect(await codeOf(two)).toBe("already_set_up");
  });
});

describe("signing in with a passkey", () => {
  it("starts a session for the passkey's member", async () => {
    const passkey = await newSoftPasskey();
    await setUp(passkey, "Ada");
    const response = await signIn(passkey);
    expect(response.status).toBe(200);
    expect(SignedIn.parse(await response.json()).member.displayName).toBe("Ada");
    const cookie = sessionOf(response);
    expect((await me(cookie)).status).toBe(200);
    const row = await env.DB.prepare("SELECT counter, last_used_at FROM passkeys").first<{
      counter: number;
      last_used_at: string | null;
    }>();
    expect(row?.counter).toBe(passkey.counter);
    expect(row?.last_used_at).not.toBeNull();
  });

  it("refuses a passkey the household does not have", async () => {
    await setUp(await newSoftPasskey());
    const response = await signIn(await newSoftPasskey());
    expect(response.status).toBe(401);
    expect(await codeOf(response)).toBe("unknown_passkey");
    expect(response.headers.get("Set-Cookie")).toBeNull();
  });

  it("refuses an answer from another origin, or without the person verified", async () => {
    const passkey = await newSoftPasskey();
    await setUp(passkey);
    const elsewhere = await signIn(passkey, { origin: "https://elsewhere.test" });
    expect(elsewhere.status).toBe(401);
    expect(await codeOf(elsewhere)).toBe("sign_in_failed");
    const unverified = await signIn(passkey, { flags: FLAG.UP });
    expect(unverified.status).toBe(401);
  });

  it("uses a challenge once", async () => {
    const passkey = await newSoftPasskey();
    await setUp(passkey);
    const challenge = await challengeFrom(await call("POST", "/auth/sign-in/options"));
    const first = await softAssert(passkey, { challenge, origin: APP, rpId: RP });
    expect((await call("POST", "/auth/sign-in", { body: { answer: first } })).status).toBe(200);
    const again = await softAssert(passkey, { challenge, origin: APP, rpId: RP });
    const second = await call("POST", "/auth/sign-in", { body: { answer: again } });
    expect(second.status).toBe(401);
  });

  it("refuses a challenge given for another purpose, or past its five minutes", async () => {
    const passkey = await newSoftPasskey();
    await setUp(passkey);
    const forSetup = await challengeFrom(
      await call("POST", "/auth/setup/options", { body: { secret: SECRET } }),
    );
    const wrongPurpose = await call("POST", "/auth/sign-in", {
      body: { answer: await softAssert(passkey, { challenge: forSetup, origin: APP, rpId: RP }) },
    });
    expect(wrongPurpose.status).toBe(401);

    const late = await challengeFrom(await call("POST", "/auth/sign-in/options"));
    await env.DB.prepare("UPDATE auth_challenges SET expires_at = ?1 WHERE challenge = ?2")
      .bind(new Date(Date.now() - 1000).toISOString(), late)
      .run();
    const tooLate = await call("POST", "/auth/sign-in", {
      body: { answer: await softAssert(passkey, { challenge: late, origin: APP, rpId: RP }) },
    });
    expect(tooLate.status).toBe(401);
  });

  it("refuses a disabled member", async () => {
    const passkey = await newSoftPasskey();
    await setUp(passkey);
    await env.DB.prepare("UPDATE members SET disabled_at = ?1")
      .bind(new Date().toISOString())
      .run();
    const response = await signIn(passkey);
    expect(response.status).toBe(403);
    expect(await codeOf(response)).toBe("member_disabled");
  });

  it("refuses a sign-in another site's page sent", async () => {
    const response = await call("POST", "/auth/sign-in/options", {
      headers: { "Sec-Fetch-Site": "cross-site" },
    });
    expect(response.status).toBe(403);
    expect(await codeOf(response)).toBe("cross_site_request");
  });

  it("works on localhost over plain HTTP, with a cookie a browser takes there", async () => {
    const local = "http://localhost:8787";
    const passkey = await newSoftPasskey();
    const challenge = await challengeFrom(
      await call("POST", "/auth/setup/options", {
        base: local,
        body: { secret: SECRET, name: "Ada" },
      }),
    );
    // The page is Vite's, on another port, as in `pnpm dev`.
    const page = "http://localhost:5173";
    const answer = await softRegister(passkey, { challenge, origin: page, rpId: "localhost" });
    const response = await call("POST", "/auth/setup", {
      base: local,
      headers: { Origin: page },
      body: { secret: SECRET, name: "Ada", answer },
    });
    expect(response.status).toBe(200);
    const set = response.headers.get("Set-Cookie") ?? "";
    expect(set).toMatch(/^recipeflare=[A-Za-z0-9_-]{43};/);
    expect(set).not.toContain("Secure");
    const cookie = set.split(";")[0] ?? "";
    expect((await call("GET", "/me", { base: local, cookie })).status).toBe(200);
  });

  it("is limited to ten tries a minute from one address", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 11; i += 1) {
      statuses.push((await call("POST", "/auth/sign-in/options")).status);
    }
    expect(statuses.slice(0, 10).every((status) => status === 200)).toBe(true);
    const last = await call("POST", "/auth/sign-in/options");
    expect(last.status).toBe(429);
    expect(await codeOf(last)).toBe("too_many_tries");
    // Another address is not held back.
    addresses += 1;
    address = `192.0.2.${addresses}`;
    expect((await call("POST", "/auth/sign-in/options")).status).toBe(200);
  });
});

describe("a session", () => {
  it("costs an ordinary request one read", async () => {
    const cookie = await setUp(await newSoftPasskey());
    const { db, counts } = countingDatabase(env.DB);
    const response = await call("GET", "/me", { cookie, bindings: settings({ DB: db }) });
    expect(response.status).toBe(200);
    expect(counts()).toEqual({ batches: 0, statementsOutsideABatch: 1 });
  });

  it("is refused once it has ended, and the cookie is cleared", async () => {
    const cookie = await setUp(await newSoftPasskey());
    await env.DB.prepare("UPDATE sessions SET expires_at = ?1")
      .bind(new Date(Date.now() - 1000).toISOString())
      .run();
    const response = await me(cookie);
    expect(response.status).toBe(401);
    expect(await codeOf(response)).toBe("session_ended");
    expect(response.headers.get("Set-Cookie")).toMatch(/^__Host-recipeflare=;.*Max-Age=0/);
  });

  it("refuses a cookie that is not a session's", async () => {
    await setUp(await newSoftPasskey());
    for (const value of ["nonsense", "A".repeat(43)]) {
      const response = await me(`__Host-recipeflare=${value}`);
      expect(response.status).toBe(401);
      expect(await codeOf(response)).toBe("session_ended");
    }
  });

  it("does not fall through to Access when it is refused", async () => {
    await setUp(await newSoftPasskey());
    const response = await call("GET", "/me", {
      cookie: `__Host-recipeflare=${"A".repeat(43)}`,
      bindings: settings({ AUTH_PROVIDERS: "session,access" }),
    });
    expect(await codeOf(response)).toBe("session_ended");
  });

  it("is refused for a member who has been disabled", async () => {
    const cookie = await setUp(await newSoftPasskey());
    await env.DB.prepare("UPDATE members SET disabled_at = ?1")
      .bind(new Date().toISOString())
      .run();
    const response = await me(cookie);
    expect(response.status).toBe(403);
    expect(await codeOf(response)).toBe("member_disabled");
  });

  it("moves its end on when used a day or more after it last was", async () => {
    const cookie = await setUp(await newSoftPasskey());
    // Used just now: nothing is written, and no cookie is sent again.
    expect((await me(cookie)).headers.get("Set-Cookie")).toBeNull();

    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
    const soon = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    await env.DB.prepare("UPDATE sessions SET last_used_at = ?1, expires_at = ?2")
      .bind(twoDaysAgo, soon)
      .run();
    const response = await me(cookie);
    expect(response.status).toBe(200);
    expect(response.headers.get("Set-Cookie")).toContain(cookie);
    const row = await env.DB.prepare("SELECT last_used_at, expires_at FROM sessions").first<{
      last_used_at: string;
      expires_at: string;
    }>();
    expect(Date.parse(row?.last_used_at ?? "")).toBeGreaterThan(Date.parse(twoDaysAgo));
    expect(Date.parse(row?.expires_at ?? "")).toBeGreaterThan(
      Date.now() + (SESSION_DAYS - 1) * 24 * 60 * 60 * 1000,
    );
  });

  it("clears out sessions and challenges that have ended when someone signs in", async () => {
    const passkey = await newSoftPasskey();
    await setUp(passkey);
    await env.DB.prepare("UPDATE sessions SET expires_at = ?1")
      .bind(new Date(Date.now() - 1000).toISOString())
      .run();
    await call("POST", "/auth/sign-in/options");
    await env.DB.prepare("UPDATE auth_challenges SET expires_at = ?1")
      .bind(new Date(Date.now() - 1000).toISOString())
      .run();
    expect((await signIn(passkey)).status).toBe(200);
    const counts = await env.DB.prepare(
      "SELECT (SELECT COUNT(*) FROM sessions) AS sessions, (SELECT COUNT(*) FROM auth_challenges) AS challenges",
    ).first<{ sessions: number; challenges: number }>();
    expect(counts).toEqual({ sessions: 1, challenges: 0 });
  });
});

describe("signing out", () => {
  it("ends this session and clears the cookie", async () => {
    const passkey = await newSoftPasskey();
    const first = await setUp(passkey);
    const second = sessionOf(await signIn(passkey));
    const response = await call("POST", "/auth/sign-out", { cookie: first, body: {} });
    expect(response.status).toBe(204);
    expect(response.headers.get("Set-Cookie")).toMatch(/Max-Age=0/);
    expect((await me(first)).status).toBe(401);
    expect((await me(second)).status).toBe(200);
  });

  it("ends every session of the member's when asked", async () => {
    const passkey = await newSoftPasskey();
    const first = await setUp(passkey);
    const second = sessionOf(await signIn(passkey));
    await call("POST", "/auth/sign-out", { cookie: first, body: { everywhere: true } });
    expect((await me(first)).status).toBe(401);
    expect((await me(second)).status).toBe(401);
  });

  it("needs a member", async () => {
    expect((await call("POST", "/auth/sign-out", { body: {} })).status).toBe(401);
  });
});

describe("a member's own passkeys and sessions", () => {
  async function addPasskey(cookie: string, passkey: SoftPasskey, name?: string) {
    const challenge = await challengeFrom(await call("POST", "/me/passkeys/options", { cookie }));
    const answer = await softRegister(passkey, { challenge, origin: APP, rpId: RP });
    return call("POST", "/me/passkeys", { cookie, body: name ? { answer, name } : { answer } });
  }

  it("lists them, with this session marked and the device named", async () => {
    const cookie = await setUp(await newSoftPasskey());
    const mine = MySignIn.parse(await (await call("GET", "/me/sign-in", { cookie })).json());
    expect(mine.passkeys).toHaveLength(1);
    expect(mine.passkeys[0]?.name).toBe("Safari on iPhone");
    expect(mine.sessions).toHaveLength(1);
    expect(mine.sessions[0]).toMatchObject({ deviceName: "Safari on iPhone", current: true });
  });

  it("adds a passkey that then signs in, renames it and removes it", async () => {
    const cookie = await setUp(await newSoftPasskey());
    const laptop = await newSoftPasskey();
    const added = await addPasskey(cookie, laptop, "Laptop");
    expect(added.status).toBe(201);
    const { id } = (await added.json()) as { id: string };
    expect((await signIn(laptop)).status).toBe(200);

    const renamed = await call("PATCH", `/me/passkeys/${id}`, {
      cookie,
      body: { name: "Work laptop" },
    });
    expect(renamed.status).toBe(204);
    let mine = MySignIn.parse(await (await call("GET", "/me/sign-in", { cookie })).json());
    expect(mine.passkeys.map((passkey) => passkey.name)).toContain("Work laptop");

    expect((await call("DELETE", `/me/passkeys/${id}`, { cookie })).status).toBe(204);
    mine = MySignIn.parse(await (await call("GET", "/me/sign-in", { cookie })).json());
    expect(mine.passkeys).toHaveLength(1);
    expect((await signIn(laptop)).status).toBe(401);
  });

  it("refuses the same passkey twice", async () => {
    const passkey = await newSoftPasskey();
    const cookie = await setUp(passkey);
    const again = await addPasskey(cookie, passkey);
    expect(again.status).toBe(409);
    expect(await codeOf(again)).toBe("passkey_exists");
  });

  it("refuses a passkey made for another member's challenge", async () => {
    const ownerCookie = await setUp(await newSoftPasskey(), "Ada");
    await env.DB.prepare(
      "INSERT INTO members (id, email, display_name, role, created_at, updated_at) VALUES (?1, NULL, 'Bo', 'member', ?2, ?2)",
    )
      .bind("01937a2b-0000-7000-8000-000000000b0b", new Date().toISOString())
      .run();
    const bobPasskey = await newSoftPasskey();
    // The owner's challenge, answered and sent with the owner's session, is the owner's;
    // the same answer sent with another member's session is refused.
    const challenge = await challengeFrom(
      await call("POST", "/me/passkeys/options", { cookie: ownerCookie }),
    );
    const answer = await softRegister(bobPasskey, { challenge, origin: APP, rpId: RP });
    // Bo's session, made by hand.
    const bobCookie = await (async () => {
      const token = "B".repeat(43);
      const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
      const hashText = btoa(String.fromCharCode(...new Uint8Array(hash)))
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");
      const now = new Date().toISOString();
      await env.DB.prepare(
        `INSERT INTO sessions (id, member_id, token_hash, device_name, created_at, last_used_at, expires_at)
         VALUES (?1, ?2, ?3, 'x', ?4, ?4, ?5)`,
      )
        .bind(
          "01937a2b-0000-7000-8000-000000000b0d",
          "01937a2b-0000-7000-8000-000000000b0b",
          hashText,
          now,
          new Date(Date.now() + 60_000).toISOString(),
        )
        .run();
      return `__Host-recipeflare=${token}`;
    })();
    const response = await call("POST", "/me/passkeys", { cookie: bobCookie, body: { answer } });
    expect(response.status).toBe(400);
    expect(await codeOf(response)).toBe("passkey_refused");
  });

  it("cannot rename or remove another member's passkey", async () => {
    await setUp(await newSoftPasskey(), "Ada");
    const owners = await env.DB.prepare("SELECT id FROM passkeys").first<{ id: string }>();
    await env.DB.prepare(
      "INSERT INTO members (id, email, display_name, role, created_at, updated_at) VALUES (?1, NULL, 'Cy', 'member', ?2, ?2)",
    )
      .bind("01937a2b-0000-7000-8000-000000000c0c", new Date().toISOString())
      .run();
    // Cy is signed in by the dev provider, on localhost, for this test only.
    const app = createApp();
    const asCy = (method: string) =>
      app.fetch(
        new Request(`http://localhost:8787/api/v1/me/passkeys/${owners?.id}`, {
          method,
          headers: { "Content-Type": "application/json" },
          body: method === "PATCH" ? JSON.stringify({ name: "Mine now" }) : undefined,
        }),
        settings({ AUTH_PROVIDERS: "", AUTH_MODE: "dev", DEV_MEMBER_EMAIL: "cy@example.com" }),
      );
    // The dev provider signs in by email; give Cy one.
    await env.DB.prepare(
      "UPDATE members SET email = 'cy@example.com' WHERE display_name = 'Cy'",
    ).run();
    expect((await asCy("PATCH")).status).toBe(404);
    expect((await asCy("DELETE")).status).toBe(404);
    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM passkeys").first<{ n: number }>();
    expect(count?.n).toBe(1);
  });
});
