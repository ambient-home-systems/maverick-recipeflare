import { env } from "cloudflare:workers";
import { ErrorBody } from "@recipeflare/schema";
import { expect } from "vitest";
import { createApp } from "../src/app";
import type { AppEnv } from "../src/auth/types";
import { type SoftPasskey, softAssert, softRegister } from "./softPasskey";

/**
 * The app's own sign-in as a browser and a phone use it, for the Worker tests of
 * passkeys, sessions, invites and members. Every auth setting is stated here; nothing
 * comes from a developer's own `.dev.vars`.
 */

export const APP = "https://recipeflare.test";
export const RP = "recipeflare.test";
export const SECRET = "a-setup-secret-long-enough-for-the-check";

type Bindings = AppEnv["Bindings"];

export function settings(overrides: Partial<Bindings> = {}): Bindings {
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

// The rate limit counts by address across a file, so each test comes from its own.
let addresses = 0;
let address = "";

/** Takes the next address to send from: each test calls it first. */
export function newAddress(): void {
  addresses += 1;
  address = `192.0.2.${addresses}`;
}

/** Empties what signing in keeps, and the members, before a test. */
export async function emptySignIn(): Promise<void> {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions"),
    env.DB.prepare("DELETE FROM passkeys"),
    env.DB.prepare("DELETE FROM auth_challenges"),
    env.DB.prepare("DELETE FROM invites"),
    env.DB.prepare("DELETE FROM import_jobs"),
    env.DB.prepare("DELETE FROM members"),
    env.DB.prepare("DELETE FROM household"),
  ]);
}

export type Call = {
  body?: unknown;
  cookie?: string;
  bindings?: Bindings;
  origin?: string;
  headers?: Record<string, string>;
  /** Where the app is: production's kind of address unless said. */
  base?: string;
};

export async function call(method: string, path: string, options: Call = {}): Promise<Response> {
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
export function sessionOf(response: Response): string {
  const set = response.headers.get("Set-Cookie") ?? "";
  const pair = set.split(";")[0] ?? "";
  expect(pair.startsWith("__Host-recipeflare=")).toBe(true);
  return pair;
}

export async function challengeFrom(response: Response): Promise<string> {
  expect(response.status).toBe(200);
  const options = (await response.json()) as { challenge: string };
  return options.challenge;
}

/** Sets up an empty install: its first owner, with a passkey. Answers with the session cookie. */
export async function setUp(passkey: SoftPasskey, name = "Ada"): Promise<string> {
  const challenge = await challengeFrom(
    await call("POST", "/auth/setup/options", { body: { secret: SECRET, name } }),
  );
  const answer = await softRegister(passkey, { challenge, origin: APP, rpId: RP });
  const response = await call("POST", "/auth/setup", { body: { secret: SECRET, name, answer } });
  expect(response.status).toBe(200);
  return sessionOf(response);
}

export async function signIn(
  passkey: SoftPasskey,
  ceremony: { origin?: string; flags?: number } = {},
) {
  const challenge = await challengeFrom(await call("POST", "/auth/sign-in/options"));
  const answer = await softAssert(passkey, {
    challenge,
    origin: ceremony.origin ?? APP,
    rpId: RP,
    flags: ceremony.flags,
  });
  return call("POST", "/auth/sign-in", { body: { answer } });
}

export async function me(cookie: string) {
  return call("GET", "/me", { cookie });
}

export async function codeOf(response: Response): Promise<string> {
  return ErrorBody.parse(await response.json()).error.code;
}
