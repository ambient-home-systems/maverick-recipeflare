import {
  AuthState,
  InviteInfo,
  type Member,
  PasskeyOptions,
  PasskeySummary,
  SignedIn,
} from "@recipeflare/schema";
import {
  type AuthenticationResponseJSON,
  browserSupportsWebAuthn,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
  startAuthentication,
  startRegistration,
  WebAuthnError,
} from "@simplewebauthn/browser";
import type { SignInOutcome } from "../pages/signin/signInOutcome";
import { ApiError, api, SignedOutError, UnreachableError } from "./client";
import { markSignedIn } from "./session";

/**
 * The browser's half of the app's own sign-in (docs/sign-in-plan.md): asking the
 * API for a passkey's options, handing them to the phone, and sending back what it
 * answered. Each step answers with how it went, in the words a screen shows, and
 * never throws. The checking is the Worker's; nothing here decides who is let in.
 */

/** Whether this browser can make and use passkeys at all. */
export function passkeysWork(): boolean {
  return browserSupportsWebAuthn();
}

/** Signed in, and who as. */
export type SignedInAs = { ok: true; member: Member };
/** How a step that signs someone in went. */
export type PasskeyResult = SignedInAs | Exclude<SignInOutcome, { ok: true }>;

/** How this install signs people in, and whether it is set up. Anyone may ask. */
export function fetchAuthState(signal?: AbortSignal): Promise<AuthState> {
  return api("/auth/state", { schema: AuthState, signal, beforeSignIn: true });
}

/** What an invite says, or `null` for one that has ended (used, canceled, run out, or never one). */
export async function fetchInvite(token: string, signal?: AbortSignal): Promise<InviteInfo | null> {
  try {
    return await api(`/auth/invites/${encodeURIComponent(token)}`, {
      schema: InviteInfo,
      signal,
      beforeSignIn: true,
    });
  } catch (error) {
    if (error instanceof ApiError && error.code === "invite_ended") {
      return null;
    }
    throw error;
  }
}

/** The ways an answer from the API can belong to one box on the screen. */
const FIELD_OF: Record<string, "secret" | "name"> = {
  wrong_secret: "secret",
  name_needed: "name",
};

/** A sentence as the API wrote it, ended as a sentence on the screen is. */
export function sentence(words: string): string {
  return /[.!?]$/.test(words) ? words : `${words}.`;
}

/**
 * Whether the phone's prompt was closed without a passkey. Browsers say so as a
 * `NotAllowedError` (also for a prompt that timed out), which the library passes
 * through as the cause of its own error.
 */
function closed(error: unknown): boolean {
  if (error instanceof WebAuthnError) {
    return (
      error.code === "ERROR_CEREMONY_ABORTED" ||
      error.name === "NotAllowedError" ||
      (error.cause instanceof Error && error.cause.name === "NotAllowedError")
    );
  }
  return (
    error instanceof Error && (error.name === "NotAllowedError" || error.name === "AbortError")
  );
}

/** What went wrong in a step, as a screen shows it. */
export function refusalOf(error: unknown): Exclude<SignInOutcome, { ok: true }> {
  if (closed(error)) {
    return { ok: false, canceled: true };
  }
  if (error instanceof WebAuthnError) {
    if (error.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") {
      return {
        ok: false,
        message:
          "This device already keeps a passkey of yours for Recipeflare, so it needs no other.",
      };
    }
    return {
      ok: false,
      message:
        "This device could not make or use a passkey. Try again, or use another phone or computer.",
    };
  }
  if (error instanceof ApiError) {
    const field = FIELD_OF[error.code];
    if (field) {
      return { ok: false, field, message: sentence(error.message) };
    }
    return { ok: false, message: sentence(error.message) };
  }
  if (error instanceof SignedOutError) {
    return { ok: false, message: "You are signed out. Sign in again first." };
  }
  if (error instanceof UnreachableError) {
    return {
      ok: false,
      message: "Recipeflare could not be reached. Check the connection and try again.",
    };
  }
  return { ok: false, message: "Something went wrong. Try again." };
}

// The options are the Worker's library's, passed through as JSON: the shared
// schema checks only their outline, and the browser's library takes them as they are.
const requestOptions = (options: PasskeyOptions) =>
  options as unknown as PublicKeyCredentialRequestOptionsJSON;
const creationOptions = (options: PasskeyOptions) =>
  options as unknown as PublicKeyCredentialCreationOptionsJSON;

/** Asks the phone to use a passkey the install knows. */
async function answerWithPasskey(options: PasskeyOptions): Promise<AuthenticationResponseJSON> {
  return startAuthentication({ optionsJSON: requestOptions(options) });
}

/** Asks the phone to make a passkey. */
async function makePasskey(options: PasskeyOptions): Promise<RegistrationResponseJSON> {
  return startRegistration({ optionsJSON: creationOptions(options) });
}

/** Signs in with a passkey the phone or computer keeps. */
export async function signInWithPasskey(): Promise<PasskeyResult> {
  try {
    const options = await api("/auth/sign-in/options", {
      method: "POST",
      body: {},
      schema: PasskeyOptions,
      beforeSignIn: true,
    });
    const answer = await answerWithPasskey(options);
    const { member } = await api("/auth/sign-in", {
      method: "POST",
      body: { answer },
      schema: SignedIn,
      beforeSignIn: true,
    });
    markSignedIn();
    return { ok: true, member };
  } catch (error) {
    return refusalOf(error);
  }
}

/** Sets up an empty install with its first owner, or adds the owner a passkey, with the setup secret. */
export async function setUpWithPasskey(given: {
  secret: string;
  name?: string;
}): Promise<PasskeyResult> {
  try {
    const options = await api("/auth/setup/options", {
      method: "POST",
      body: given,
      schema: PasskeyOptions,
      beforeSignIn: true,
    });
    const answer = await makePasskey(options);
    const { member } = await api("/auth/setup", {
      method: "POST",
      body: { ...given, answer },
      schema: SignedIn,
      beforeSignIn: true,
    });
    markSignedIn();
    return { ok: true, member };
  } catch (error) {
    return refusalOf(error);
  }
}

/** Uses an invite: makes a passkey, which signs in as the member it makes, or the member it is for. */
export async function acceptInvite(
  token: string,
  name?: string,
): Promise<PasskeyResult | { ok: false; ended: true }> {
  const path = `/auth/invites/${encodeURIComponent(token)}`;
  try {
    const options = await api(`${path}/options`, {
      method: "POST",
      body: name === undefined ? {} : { name },
      schema: PasskeyOptions,
      beforeSignIn: true,
    });
    const answer = await makePasskey(options);
    const { member } = await api(path, {
      method: "POST",
      body: name === undefined ? { answer } : { name, answer },
      schema: SignedIn,
      beforeSignIn: true,
    });
    markSignedIn();
    return { ok: true, member };
  } catch (error) {
    if (error instanceof ApiError && error.code === "invite_ended") {
      return { ok: false, ended: true };
    }
    return refusalOf(error);
  }
}

/** Adds a passkey on this device to the member signed in. */
export async function addPasskey(): Promise<
  { ok: true; passkey: PasskeySummary } | Exclude<SignInOutcome, { ok: true }>
> {
  try {
    const options = await api("/me/passkeys/options", {
      method: "POST",
      body: {},
      schema: PasskeyOptions,
    });
    const answer = await makePasskey(options);
    const passkey = await api("/me/passkeys", {
      method: "POST",
      body: { answer },
      schema: PasskeySummary,
    });
    return { ok: true, passkey };
  } catch (error) {
    return refusalOf(error);
  }
}

/** Ends this device's session, or every session of the member's. Throws as `api()` does. */
export async function signOutOfServer(everywhere: boolean): Promise<void> {
  await api("/auth/sign-out", { method: "POST", body: { everywhere } });
}
