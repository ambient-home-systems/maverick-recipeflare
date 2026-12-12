import type { ErrorBody, Member } from "@recipeflare/schema";
import type { AiSettings } from "../ai/runner";

/**
 * Settings the auth code reads. Every one is optional: a secret or a local
 * variable, never part of wrangler.jsonc, so the generated `Env` may lack it.
 */
export type AuthSettings = {
  /** Comma-separated providers that are on. Defaults to `access`. */
  AUTH_PROVIDERS?: string;
  /** `dev` turns the dev provider on, on localhost only. Lives in `.dev.vars`. */
  AUTH_MODE?: string;
  /** Who the dev provider signs in. Lives in `.dev.vars`. */
  DEV_MEMBER_EMAIL?: string;
  /** The Access team domain, such as `https://<team>.cloudflareaccess.com`. A Worker secret. */
  ACCESS_TEAM_DOMAIN?: string;
  /** The Access application's audience tag. A Worker secret. */
  ACCESS_AUD?: string;
  /** `false` stops people the provider lets through from becoming members by themselves. */
  AUTH_AUTO_ENROLL?: string;
  /**
   * Each phone's Access service token, by client ID, and its member's email
   * address, as a JSON object. A Worker secret. See `auth/serviceToken.ts`.
   */
  ACCESS_SERVICE_TOKENS?: string;
  /**
   * The setup secret (docs/sign-in-plan.md §5.3): makes the first owner of an empty
   * install, and lets the owner make a passkey when every one is lost. A Worker secret.
   */
  SETUP_SECRET?: string;
};

export type AppEnv = {
  Bindings: Env & AuthSettings & AiSettings;
  Variables: {
    /** The signed-in member. Set by the auth middleware; route handlers read identity from here only. */
    member: Member;
    /** The passkey session the request came with, when it came with one. */
    sessionId?: string;
  };
};

/**
 * Who a provider says is asking. `existingOnly` is for a sign-in that must
 * belong to someone who is already a member: it never makes one, not even the
 * household's first.
 */
export type Identity =
  | { email: string; existingOnly?: boolean }
  | {
      /** A member the provider found itself, by a session or a token. It is never made here. */
      member: Member;
      sessionId?: string;
      /** A cookie to send back with the answer: a session moved on. */
      setCookie?: string;
    };

/**
 * One way of signing in. It looks at the whole request and answers with an
 * identity, with `null` when the request is not its kind, or by throwing an
 * `AuthError` when the request is its kind and must be refused.
 */
export type IdentityProvider = {
  name: string;
  identify(request: Request, env: AppEnv["Bindings"]): Promise<Identity | null>;
};

type AuthStatus = 401 | 403 | 500 | 503;

/** A refusal, carried to the middleware, which turns it into the shared error body. */
export class AuthError extends Error {
  readonly status: AuthStatus;
  readonly code: string;
  /** A cookie to send with the refusal: one that clears a session that has ended. */
  readonly setCookie: string | undefined;

  constructor(status: AuthStatus, code: string, message: string, setCookie?: string) {
    super(message);
    this.name = "AuthError";
    this.status = status;
    this.code = code;
    this.setCookie = setCookie;
  }

  body(): ErrorBody {
    return { error: { code: this.code, message: this.message } };
  }
}

export const notSignedIn = () => new AuthError(401, "unauthenticated", "Sign in to continue");
