import { deviceName, type Member, MemberRole, newId } from "@recipeflare/schema";
import { isLoopback } from "./dev";
import { AuthError, type IdentityProvider } from "./types";

/**
 * Sessions started by a passkey (docs/sign-in-plan.md §4.3).
 *
 * The device holds a random token of 32 bytes in an HttpOnly cookie; D1 holds only its
 * SHA-256, so a read of the database cannot sign anyone in. A session ends after
 * SESSION_DAYS without use. Each use moves the end on, written at most once a day, so an
 * ordinary request is one read: the session and its member, joined.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
/** A session not used for this many days has ended. */
export const SESSION_DAYS = 90;
/** How often a session's last use is written down, and its end moved on. */
export const RENEW_AFTER_MS = DAY_MS;

/** `__Host-` binds the cookie to this exact host, over HTTPS, at `Path=/`. */
export const SESSION_COOKIE = "__Host-recipeflare";
/** On localhost, over plain HTTP, a browser refuses `__Host-` and `Secure`. */
export const LOCAL_SESSION_COOKIE = "recipeflare";

/** 32 bytes in base64url: 43 characters, no padding. */
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

export function base64url(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) {
    text += String.fromCharCode(byte);
  }
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** A random token of 32 bytes, base64url: 256 bits, so guessing one is not a concern. */
export function newToken(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

/** The SHA-256 of a token, base64url: what the database keeps in its place. */
export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return base64url(new Uint8Array(digest));
}

const isLocal = (request: Request) => isLoopback(new URL(request.url).hostname);
const cookieName = (request: Request) => (isLocal(request) ? LOCAL_SESSION_COOKIE : SESSION_COOKIE);

/** One cookie's value from a Cookie header, or null. */
export function readCookie(header: string | null, name: string): string | null {
  for (const part of (header ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at > 0 && part.slice(0, at).trim() === name) {
      return part.slice(at + 1).trim();
    }
  }
  return null;
}

function cookie(request: Request, value: string, maxAgeSeconds: number): string {
  // Lax: a write from another site is refused by the write check all the same.
  const parts = [
    `${cookieName(request)}=${value}`,
    "Path=/",
    `Max-Age=${maxAgeSeconds}`,
    "HttpOnly",
    "SameSite=Lax",
  ];
  if (!isLocal(request)) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

/** The Set-Cookie value that gives this device its session. The server still keeps the end. */
export const sessionCookie = (request: Request, token: string) =>
  cookie(request, token, SESSION_DAYS * 24 * 60 * 60);

/** The Set-Cookie value that takes the session cookie away. */
export const clearSessionCookie = (request: Request) => cookie(request, "", 0);

const endsAt = (now: number) => new Date(now + SESSION_DAYS * DAY_MS).toISOString();

/**
 * Starts a session for a member who has just signed in, and answers with the cookie
 * that carries it. Sessions and challenges that have ended are cleared out in the same
 * batch: nothing else sweeps them.
 */
export async function startSession(
  db: D1Database,
  request: Request,
  memberId: string,
  now = Date.now(),
): Promise<string> {
  const token = newToken();
  const at = new Date(now).toISOString();
  await db.batch([
    db
      .prepare(
        `INSERT INTO sessions (id, member_id, token_hash, device_name, created_at, last_used_at, expires_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?5, ?6)`,
      )
      .bind(
        newId(),
        memberId,
        await hashToken(token),
        deviceName(request.headers.get("User-Agent")),
        at,
        endsAt(now),
      ),
    db.prepare("DELETE FROM sessions WHERE expires_at <= ?1").bind(at),
    db.prepare("DELETE FROM auth_challenges WHERE expires_at <= ?1").bind(at),
  ]);
  return sessionCookie(request, token);
}

export type MemberRow = {
  member_id: string;
  email: string | null;
  display_name: string;
  role: string;
  disabled_at: string | null;
};

/** A member row as the app knows it, or a refusal for one who may no longer sign in. */
export function memberOf(row: MemberRow): Member {
  if (row.disabled_at !== null) {
    throw new AuthError(403, "member_disabled", "This member can no longer sign in");
  }
  return {
    id: row.member_id,
    email: row.email,
    displayName: row.display_name,
    role: MemberRole.parse(row.role),
  };
}

/**
 * The `session` provider: the member a session cookie belongs to.
 *
 * No cookie is not its kind. A cookie whose session is unknown or has ended is refused,
 * with the cookie cleared, and never falls through to another provider.
 */
export function sessionProvider(now: () => number = Date.now): IdentityProvider {
  return {
    name: "session",
    async identify(request, env) {
      const token = readCookie(request.headers.get("Cookie"), cookieName(request));
      if (token === null) {
        return null;
      }
      const ended = () =>
        new AuthError(
          401,
          "session_ended",
          "This sign-in has ended. Sign in again",
          clearSessionCookie(request),
        );
      if (!TOKEN.test(token)) {
        throw ended();
      }
      const row = await env.DB.prepare(
        `SELECT s.id AS session_id, s.last_used_at, s.expires_at,
                m.id AS member_id, m.email, m.display_name, m.role, m.disabled_at
         FROM sessions s JOIN members m ON m.id = s.member_id
         WHERE s.token_hash = ?1`,
      )
        .bind(await hashToken(token))
        .first<MemberRow & { session_id: string; last_used_at: string; expires_at: string }>();
      const at = now();
      if (!row || Date.parse(row.expires_at) <= at) {
        throw ended();
      }
      const member = memberOf(row);
      if (at - Date.parse(row.last_used_at) < RENEW_AFTER_MS) {
        return { member, sessionId: row.session_id };
      }
      await env.DB.prepare("UPDATE sessions SET last_used_at = ?1, expires_at = ?2 WHERE id = ?3")
        .bind(new Date(at).toISOString(), endsAt(at), row.session_id)
        .run();
      return {
        member,
        sessionId: row.session_id,
        setCookie: sessionCookie(request, token),
      };
    },
  };
}
