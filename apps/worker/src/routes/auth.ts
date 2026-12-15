import {
  AcceptInviteBody,
  AddPasskeyBody,
  type AuthState,
  DeviceCreate,
  type DeviceCreated,
  DeviceScope,
  type DeviceSummary,
  deviceName,
  type InviteInfo,
  InviteOptionsBody,
  type Member,
  type MySignIn,
  newId,
  RenamePasskeyBody,
  SetupBody,
  SetupOptionsBody,
  type SignedIn,
  SignInBody,
  SignOutBody,
} from "@recipeflare/schema";
import { type Context, Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { clearSessionCookie, hashToken, memberOf, newToken, startSession } from "../auth/session";
import { type AppEnv, AuthError } from "../auth/types";
import {
  checkNewPasskey,
  checkSignIn,
  passkeyUserName,
  registrationOptions,
  signInOptions,
} from "../auth/webauthn";
import { errorBody, jsonBody, notFound } from "../http";

/**
 * The app's own sign-in (docs/sign-in-plan.md §7.3).
 *
 * `authPublicRoutes` need no member: they are how one is had. They are mounted after
 * the write check and before the member check, each behind the rate limit, and answer
 * 404 on an install whose `AUTH_PROVIDERS` does not name `session`. Everything else
 * here has a member on its context, as every other route does.
 */

type Env = AppEnv["Bindings"];

/** The setup secret must be at least this long to count as set. */
export const SETUP_SECRET_MIN = 24;
/** Enough passkeys for every device a member has, and a guard against a loop that adds them. */
export const MAX_PASSKEYS = 20;
/** A member has at most this many device tokens. */
export const MAX_DEVICES = 20;

/** The household's first owner is made with this name when none is given. */
const HOUSEHOLD = { name: "Household", slug: "household" };

/** Whether this install signs people in with passkeys: `AUTH_PROVIDERS` names `session`. */
/** Whether `AUTH_PROVIDERS` names a provider. */
function providerOn(env: Env, name: string): boolean {
  return (env.AUTH_PROVIDERS ?? "")
    .split(",")
    .map((listed) => listed.trim())
    .includes(name);
}

export function passkeysOn(env: Env): boolean {
  return providerOn(env, "session");
}

/** Whether device tokens sign the Shortcut in here. */
export function devicesOn(env: Env): boolean {
  return providerOn(env, "device");
}

function setupSecret(env: Env): string | null {
  const secret = (env.SETUP_SECRET ?? "").trim();
  if (secret === "") {
    return null;
  }
  if (secret.length < SETUP_SECRET_MIN) {
    console.error(
      `auth: SETUP_SECRET is shorter than ${SETUP_SECRET_MIN} characters, so it is not used`,
    );
    return null;
  }
  return secret;
}

/** Compares in constant time: both sides are hashed first, so their lengths are the same. */
async function sameSecret(given: string, secret: string): Promise<boolean> {
  const digest = async (text: string) =>
    crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  const [a, b] = await Promise.all([digest(given.trim()), digest(secret)]);
  return crypto.subtle.timingSafeEqual(a, b);
}

/** A brake on guessing, per address and per kind of try. Null when it may go on. */
async function limited(c: Context<AppEnv>, kind: string): Promise<Response | null> {
  const address = c.req.header("CF-Connecting-IP") ?? "unknown";
  const { success } = await c.env.AUTH_LIMIT.limit({ key: `${kind}:${address}` });
  return success
    ? null
    : c.json(errorBody("too_many_tries", "Too many tries. Wait a minute, then try again"), 429);
}

async function anyMembers(db: D1Database): Promise<boolean> {
  return (await db.prepare("SELECT 1 AS one FROM members LIMIT 1").first()) !== null;
}

async function ownerOf(db: D1Database) {
  return db
    .prepare(
      "SELECT id AS member_id, email, display_name, role, disabled_at FROM members WHERE role = 'owner' LIMIT 1",
    )
    .first<{
      member_id: string;
      email: string | null;
      display_name: string;
      role: string;
      disabled_at: string | null;
    }>();
}

export async function passkeysOf(db: D1Database, memberId: string) {
  const { results } = await db
    .prepare("SELECT credential_id, transports FROM passkeys WHERE member_id = ?1")
    .bind(memberId)
    .all<{ credential_id: string; transports: string }>();
  return results.map((row) => ({ credentialId: row.credential_id, transports: row.transports }));
}

async function keepPasskey(
  db: D1Database,
  request: Request,
  passkey: NonNullable<Awaited<ReturnType<typeof checkNewPasskey>>>,
  name: string | undefined,
  now: string,
): Promise<D1PreparedStatement> {
  return db
    .prepare(
      `INSERT INTO passkeys (id, member_id, credential_id, public_key, counter, transports, backed_up, name, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`,
    )
    .bind(
      newId(),
      passkey.memberId,
      passkey.credentialId,
      passkey.publicKey,
      passkey.counter,
      passkey.transports,
      passkey.backedUp ? 1 : 0,
      name ?? deviceName(request.headers.get("User-Agent")),
      now,
    );
}

/** An invite token is 32 random bytes in base64url. */
const INVITE_TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** An invite that may still be used, found by its token, with who made it and whom it is for. */
async function openInvite(db: D1Database, token: string) {
  if (!INVITE_TOKEN.test(token)) {
    return null;
  }
  return db
    .prepare(
      `SELECT i.id, i.member_id, i.name, i.expires_at, c.display_name AS invited_by,
              m.display_name AS member_name, m.email AS member_email, m.disabled_at AS member_disabled_at
       FROM invites i
       JOIN members c ON c.id = i.created_by
       LEFT JOIN members m ON m.id = i.member_id
       WHERE i.token_hash = ?1 AND i.used_at IS NULL AND i.canceled_at IS NULL AND i.expires_at > ?2`,
    )
    .bind(await hashToken(token), new Date().toISOString())
    .first<{
      id: string;
      member_id: string | null;
      name: string | null;
      expires_at: string;
      invited_by: string;
      member_name: string | null;
      member_email: string | null;
      member_disabled_at: string | null;
    }>();
}

const inviteEnded = (c: Context<AppEnv>) =>
  c.json(
    errorBody(
      "invite_ended",
      "This invite has been used, canceled or has run out. Ask for a new one",
    ),
    404,
  );
const memberDisabled = (c: Context<AppEnv>) =>
  c.json(errorBody("member_disabled", "This member can no longer sign in"), 403);

const wrongSecret = (c: Context<AppEnv>) =>
  c.json(errorBody("wrong_secret", "That is not this install's setup secret"), 403);
const noSecret = (c: Context<AppEnv>) =>
  c.json(
    errorBody(
      "setup_not_configured",
      "This install has no setup secret. Set SETUP_SECRET and deploy",
    ),
    503,
  );
const passkeyRefused = (c: Context<AppEnv>) =>
  c.json(errorBody("passkey_refused", "The passkey could not be checked. Try again"), 400);
const alreadyKnown = (c: Context<AppEnv>) =>
  c.json(errorBody("passkey_exists", "This passkey is already one of this household's"), 409);

function isUniqueClash(error: unknown): boolean {
  return /UNIQUE/i.test(String(error));
}

/** A refusal the session code raises (a disabled member), as the shared error body. */
function refusal(c: Context<AppEnv>, error: unknown): Response {
  if (error instanceof AuthError) {
    return c.json(error.body(), error.status);
  }
  throw error;
}

/**
 * Lets a request on only where passkeys sign people in. Given to each route, not to the
 * group: the group shares `/auth` with routes that are not its own, such as Access's
 * `/auth/refresh`, which must still be reached.
 */
export const whenPasskeys = createMiddleware<AppEnv>(async (c, next) => {
  if (!passkeysOn(c.env)) {
    return notFound(c);
  }
  await next();
});

export const authPublicRoutes = new Hono<AppEnv>()
  .get("/state", async (c) => {
    const body: AuthState = {
      passkeys: passkeysOn(c.env),
      devices: devicesOn(c.env),
      needsSetup: !(await anyMembers(c.env.DB)),
      setupSecret: setupSecret(c.env) !== null,
    };
    return c.json(body);
  })
  .post("/sign-in/options", whenPasskeys, async (c) => {
    const stop = await limited(c, "sign-in");
    if (stop) {
      return stop;
    }
    return c.json(await signInOptions(c.env.DB, c.req.raw));
  })
  .post("/sign-in", whenPasskeys, jsonBody(SignInBody), async (c) => {
    const stop = await limited(c, "sign-in");
    if (stop) {
      return stop;
    }
    const { answer } = c.req.valid("json");
    const row = await c.env.DB.prepare(
      `SELECT p.id AS passkey_id, p.credential_id, p.public_key, p.counter, p.transports,
              m.id AS member_id, m.email, m.display_name, m.role, m.disabled_at
       FROM passkeys p JOIN members m ON m.id = p.member_id
       WHERE p.credential_id = ?1`,
    )
      .bind(answer.id)
      .first<{
        passkey_id: string;
        credential_id: string;
        public_key: string;
        counter: number;
        transports: string;
        member_id: string;
        email: string | null;
        display_name: string;
        role: string;
        disabled_at: string | null;
      }>();
    if (!row) {
      return c.json(
        errorBody("unknown_passkey", "This passkey is not one of this household's"),
        401,
      );
    }
    const checked = await checkSignIn(c.env.DB, c.req.raw, answer, {
      credentialId: row.credential_id,
      publicKey: row.public_key,
      counter: row.counter,
      transports: row.transports,
    });
    if (!checked) {
      return c.json(
        errorBody("sign_in_failed", "The passkey could not be checked. Try again"),
        401,
      );
    }
    let member: Member;
    try {
      member = memberOf(row);
    } catch (error) {
      return refusal(c, error);
    }
    if (checked.counter < row.counter) {
      // Kept, not enforced: a passkey that is copied between devices can do this.
      console.warn("auth: a passkey's counter went backwards");
    }
    await c.env.DB.prepare("UPDATE passkeys SET counter = ?1, last_used_at = ?2 WHERE id = ?3")
      .bind(checked.counter, new Date().toISOString(), row.passkey_id)
      .run();
    c.header("Set-Cookie", await startSession(c.env.DB, c.req.raw, member.id));
    const body: SignedIn = { member };
    return c.json(body);
  })
  .post("/setup/options", whenPasskeys, jsonBody(SetupOptionsBody), async (c) => {
    const stop = await limited(c, "setup");
    if (stop) {
      return stop;
    }
    const secret = setupSecret(c.env);
    if (secret === null) {
      return noSecret(c);
    }
    const { secret: given, name } = c.req.valid("json");
    if (!(await sameSecret(given, secret))) {
      return wrongSecret(c);
    }
    const owner = await ownerOf(c.env.DB);
    if (owner) {
      const options = await registrationOptions(
        c.env.DB,
        c.req.raw,
        "setup",
        {
          id: owner.member_id,
          name: passkeyUserName({ email: owner.email, displayName: owner.display_name }),
        },
        await passkeysOf(c.env.DB, owner.member_id),
      );
      return c.json(options);
    }
    if (await anyMembers(c.env.DB)) {
      // Members and no owner: not something the app makes. Refuse rather than guess.
      return c.json(errorBody("no_owner", "This household has no owner"), 409);
    }
    if (!name) {
      return c.json(errorBody("name_needed", "Say what the household should call you"), 400);
    }
    // The member is made when the passkey comes back; this is the ID they will have.
    return c.json(
      await registrationOptions(c.env.DB, c.req.raw, "setup", { id: newId(), name }, []),
    );
  })
  .post("/setup", whenPasskeys, jsonBody(SetupBody), async (c) => {
    const stop = await limited(c, "setup");
    if (stop) {
      return stop;
    }
    const secret = setupSecret(c.env);
    if (secret === null) {
      return noSecret(c);
    }
    const { secret: given, name, answer } = c.req.valid("json");
    if (!(await sameSecret(given, secret))) {
      return wrongSecret(c);
    }
    const passkey = await checkNewPasskey(c.env.DB, c.req.raw, "setup", answer);
    if (!passkey) {
      return passkeyRefused(c);
    }
    const db = c.env.DB;
    const now = new Date().toISOString();
    let owner = await ownerOf(db);
    if (!owner) {
      if (!name) {
        return c.json(errorBody("name_needed", "Say what the household should call you"), 400);
      }
      // Each statement decides for itself whether anyone is here yet, so two setups at
      // once still give one household and one owner.
      await db.batch([
        db
          .prepare(
            `INSERT INTO household (id, name, slug, created_at)
             SELECT ?1, ?2, ?3, ?4 WHERE NOT EXISTS (SELECT 1 FROM household)`,
          )
          .bind(newId(), HOUSEHOLD.name, HOUSEHOLD.slug, now),
        db
          .prepare(
            `INSERT INTO members (id, email, display_name, role, created_at, updated_at)
             SELECT ?1, NULL, ?2, 'owner', ?3, ?3 WHERE NOT EXISTS (SELECT 1 FROM members)`,
          )
          .bind(passkey.memberId, name, now),
      ]);
      owner = await ownerOf(db);
    }
    if (!owner || owner.member_id !== passkey.memberId) {
      // Set up by someone else meanwhile, or a challenge for another owner.
      return c.json(errorBody("already_set_up", "This install has been set up already"), 409);
    }
    let member: Member;
    try {
      member = memberOf(owner);
    } catch (error) {
      return refusal(c, error);
    }
    try {
      await (await keepPasskey(db, c.req.raw, passkey, undefined, now)).run();
    } catch (error) {
      if (isUniqueClash(error)) {
        return alreadyKnown(c);
      }
      throw error;
    }
    c.header("Set-Cookie", await startSession(db, c.req.raw, member.id));
    const body: SignedIn = { member };
    return c.json(body);
  })
  .get("/invites/:token", whenPasskeys, async (c) => {
    const stop = await limited(c, "invite");
    if (stop) {
      return stop;
    }
    const invite = await openInvite(c.env.DB, c.req.param("token"));
    if (!invite) {
      return inviteEnded(c);
    }
    const household = await c.env.DB.prepare("SELECT name FROM household LIMIT 1").first<{
      name: string;
    }>();
    const body: InviteInfo = {
      kind: invite.member_id === null ? "new" : "passkey",
      household: household?.name ?? "Household",
      invitedBy: invite.invited_by,
      name: invite.member_id === null ? invite.name : invite.member_name,
      expiresAt: invite.expires_at,
    };
    return c.json(body);
  })
  .post("/invites/:token/options", whenPasskeys, jsonBody(InviteOptionsBody), async (c) => {
    const stop = await limited(c, "invite");
    if (stop) {
      return stop;
    }
    const db = c.env.DB;
    const invite = await openInvite(db, c.req.param("token"));
    if (!invite) {
      return inviteEnded(c);
    }
    if (invite.member_id !== null) {
      if (invite.member_disabled_at !== null) {
        return memberDisabled(c);
      }
      const options = await registrationOptions(
        db,
        c.req.raw,
        "invite",
        {
          id: invite.member_id,
          name: passkeyUserName({
            email: invite.member_email,
            displayName: invite.member_name ?? "",
          }),
        },
        await passkeysOf(db, invite.member_id),
        Date.now(),
        invite.id,
      );
      return c.json(options);
    }
    const name = c.req.valid("json").name ?? invite.name;
    if (!name) {
      return c.json(errorBody("name_needed", "Say what the household should call you"), 400);
    }
    // The member is made when the passkey comes back; this is the ID they will have.
    return c.json(
      await registrationOptions(
        db,
        c.req.raw,
        "invite",
        { id: newId(), name },
        [],
        Date.now(),
        invite.id,
      ),
    );
  })
  .post("/invites/:token", whenPasskeys, jsonBody(AcceptInviteBody), async (c) => {
    const stop = await limited(c, "invite");
    if (stop) {
      return stop;
    }
    const db = c.env.DB;
    const invite = await openInvite(db, c.req.param("token"));
    if (!invite) {
      return inviteEnded(c);
    }
    const { name: givenName, answer } = c.req.valid("json");
    const name = givenName ?? invite.name;
    if (invite.member_id === null && !name) {
      return c.json(errorBody("name_needed", "Say what the household should call you"), 400);
    }
    if (invite.member_id !== null && invite.member_disabled_at !== null) {
      return memberDisabled(c);
    }
    const passkey = await checkNewPasskey(db, c.req.raw, "invite", answer);
    if (
      !passkey ||
      passkey.inviteId !== invite.id ||
      (invite.member_id !== null && passkey.memberId !== invite.member_id)
    ) {
      return passkeyRefused(c);
    }
    const now = new Date().toISOString();
    const passkeyId = newId();
    // One batch, so a passkey the household already has undoes the whole of it and leaves
    // the invite open. The claim names this passkey, and each insert goes ahead only if
    // the invite names it after the claim: an invite used twice at once makes one member,
    // even when both answers carry the same time.
    const claimed = "EXISTS (SELECT 1 FROM invites WHERE id = ?2 AND passkey_id = ?4)";
    const statements = [
      db
        .prepare(
          `UPDATE invites SET used_at = ?1, passkey_id = ?2
           WHERE id = ?3 AND used_at IS NULL AND canceled_at IS NULL AND expires_at > ?1`,
        )
        .bind(now, passkeyId, invite.id),
    ];
    if (invite.member_id === null) {
      statements.push(
        db
          .prepare(
            `INSERT INTO members (id, email, display_name, role, created_at, updated_at)
             SELECT ?1, NULL, ?5, 'member', ?3, ?3 WHERE ${claimed}`,
          )
          .bind(passkey.memberId, invite.id, now, passkeyId, name),
      );
    }
    statements.push(
      db
        .prepare(
          `INSERT INTO passkeys (id, member_id, credential_id, public_key, counter, transports, backed_up, name, created_at)
           SELECT ?4, ?1, ?5, ?6, ?7, ?8, ?9, ?10, ?3 WHERE ${claimed}`,
        )
        .bind(
          passkey.memberId,
          invite.id,
          now,
          passkeyId,
          passkey.credentialId,
          passkey.publicKey,
          passkey.counter,
          passkey.transports,
          passkey.backedUp ? 1 : 0,
          deviceName(c.req.header("User-Agent")),
        ),
    );
    let results: D1Result[];
    try {
      results = await db.batch(statements);
    } catch (error) {
      if (isUniqueClash(error)) {
        return alreadyKnown(c);
      }
      throw error;
    }
    if (!results[0]?.meta.changes) {
      return inviteEnded(c);
    }
    const row = await db
      .prepare(
        "SELECT id AS member_id, email, display_name, role, disabled_at FROM members WHERE id = ?1",
      )
      .bind(passkey.memberId)
      .first<{
        member_id: string;
        email: string | null;
        display_name: string;
        role: string;
        disabled_at: string | null;
      }>();
    if (!row) {
      throw new Error("A member an invite made could not be read back");
    }
    let member: Member;
    try {
      member = memberOf(row);
    } catch (error) {
      return refusal(c, error);
    }
    c.header("Set-Cookie", await startSession(db, c.req.raw, member.id));
    const body: SignedIn = { member };
    return c.json(body);
  });

/** Signed in: signing out. */
export const authRoutes = new Hono<AppEnv>().post("/sign-out", jsonBody(SignOutBody), async (c) => {
  const { everywhere } = c.req.valid("json");
  const sessionId = c.get("sessionId");
  if (everywhere) {
    await c.env.DB.prepare("DELETE FROM sessions WHERE member_id = ?1")
      .bind(c.get("member").id)
      .run();
  } else if (sessionId) {
    await c.env.DB.prepare("DELETE FROM sessions WHERE id = ?1").bind(sessionId).run();
  }
  c.header("Set-Cookie", clearSessionCookie(c.req.raw));
  return c.body(null, 204);
});

/** Signed in: how the member signs in, their passkeys and their sessions. */
export const mySignInRoutes = new Hono<AppEnv>()
  .get("/sign-in", async (c) => {
    const member = c.get("member");
    const current = c.get("sessionId");
    const [passkeys, devices, sessions] = await c.env.DB.batch<Record<string, unknown>>([
      c.env.DB.prepare(
        `SELECT id, name, backed_up, created_at, last_used_at FROM passkeys
         WHERE member_id = ?1 ORDER BY created_at`,
      ).bind(member.id),
      c.env.DB.prepare(
        `SELECT id, name, scope, created_at, last_used_at FROM device_tokens
         WHERE member_id = ?1 ORDER BY created_at`,
      ).bind(member.id),
      c.env.DB.prepare(
        `SELECT id, device_name, created_at, last_used_at FROM sessions
         WHERE member_id = ?1 AND expires_at > ?2 ORDER BY last_used_at DESC`,
      ).bind(member.id, new Date().toISOString()),
    ]);
    const body: MySignIn = {
      passkeys: (passkeys?.results ?? []).map((row) => ({
        id: String(row.id),
        name: String(row.name),
        backedUp: row.backed_up === 1 || row.backed_up === true,
        createdAt: String(row.created_at),
        lastUsedAt: row.last_used_at === null ? null : String(row.last_used_at),
      })),
      devices: (devices?.results ?? []).map((row) => deviceOf(row)),
      sessions: (sessions?.results ?? []).map((row) => ({
        id: String(row.id),
        deviceName: String(row.device_name),
        createdAt: String(row.created_at),
        lastUsedAt: String(row.last_used_at),
        current: row.id === current,
      })),
    };
    return c.json(body);
  })
  .post("/passkeys/options", async (c) => {
    if (!passkeysOn(c.env)) {
      return notFound(c);
    }
    const member = c.get("member");
    const existing = await passkeysOf(c.env.DB, member.id);
    if (existing.length >= MAX_PASSKEYS) {
      return c.json(
        errorBody(
          "too_many_passkeys",
          `Remove a passkey first: a member has at most ${MAX_PASSKEYS}`,
        ),
        409,
      );
    }
    return c.json(
      await registrationOptions(
        c.env.DB,
        c.req.raw,
        "register",
        { id: member.id, name: passkeyUserName(member) },
        existing,
      ),
    );
  })
  .post("/passkeys", jsonBody(AddPasskeyBody), async (c) => {
    if (!passkeysOn(c.env)) {
      return notFound(c);
    }
    const member = c.get("member");
    const { answer, name } = c.req.valid("json");
    const passkey = await checkNewPasskey(c.env.DB, c.req.raw, "register", answer);
    if (!passkey || passkey.memberId !== member.id) {
      return passkeyRefused(c);
    }
    const now = new Date().toISOString();
    try {
      await (await keepPasskey(c.env.DB, c.req.raw, passkey, name, now)).run();
    } catch (error) {
      if (isUniqueClash(error)) {
        return alreadyKnown(c);
      }
      throw error;
    }
    const row = await c.env.DB.prepare(
      "SELECT id, name, backed_up, created_at FROM passkeys WHERE credential_id = ?1",
    )
      .bind(passkey.credentialId)
      .first<{ id: string; name: string; backed_up: number; created_at: string }>();
    if (!row) {
      throw new Error("A passkey just kept could not be read back");
    }
    return c.json(
      {
        id: row.id,
        name: row.name,
        backedUp: row.backed_up === 1,
        createdAt: row.created_at,
        lastUsedAt: null,
      },
      201,
    );
  })
  .patch("/passkeys/:id", jsonBody(RenamePasskeyBody), async (c) => {
    const { name } = c.req.valid("json");
    const result = await c.env.DB.prepare(
      "UPDATE passkeys SET name = ?1 WHERE id = ?2 AND member_id = ?3",
    )
      .bind(name, c.req.param("id"), c.get("member").id)
      .run();
    return result.meta.changes ? c.body(null, 204) : notFound(c);
  })
  .delete("/passkeys/:id", async (c) => {
    const result = await c.env.DB.prepare("DELETE FROM passkeys WHERE id = ?1 AND member_id = ?2")
      .bind(c.req.param("id"), c.get("member").id)
      .run();
    return result.meta.changes ? c.body(null, 204) : notFound(c);
  })
  .post("/devices", jsonBody(DeviceCreate), async (c) => {
    if (!devicesOn(c.env)) {
      return notFound(c);
    }
    const db = c.env.DB;
    const member = c.get("member");
    const { name } = c.req.valid("json");
    const token = newToken();
    const id = newId();
    const now = new Date().toISOString();
    // One statement: the cap is checked as the row goes in, so two at once cannot pass it.
    const result = await db
      .prepare(
        `INSERT INTO device_tokens (id, member_id, name, token_hash, scope, created_at)
         SELECT ?1, ?2, ?3, ?4, 'import', ?5
         WHERE (SELECT COUNT(*) FROM device_tokens WHERE member_id = ?2) < ?6`,
      )
      .bind(id, member.id, name, await hashToken(token), now, MAX_DEVICES)
      .run();
    if (!result.meta.changes) {
      return c.json(
        errorBody("too_many_devices", `Remove a device first: a member has at most ${MAX_DEVICES}`),
        409,
      );
    }
    const body: DeviceCreated = {
      device: { id, name, scope: "import", createdAt: now, lastUsedAt: null },
      token,
    };
    return c.json(body, 201);
  })
  .delete("/devices/:id", async (c) => {
    const result = await c.env.DB.prepare(
      "DELETE FROM device_tokens WHERE id = ?1 AND member_id = ?2",
    )
      .bind(c.req.param("id"), c.get("member").id)
      .run();
    return result.meta.changes ? c.body(null, 204) : notFound(c);
  });

function deviceOf(row: Record<string, unknown>): DeviceSummary {
  return {
    id: String(row.id),
    name: String(row.name),
    scope: DeviceScope.parse(row.scope),
    createdAt: String(row.created_at),
    lastUsedAt: row.last_used_at === null ? null : String(row.last_used_at),
  };
}
