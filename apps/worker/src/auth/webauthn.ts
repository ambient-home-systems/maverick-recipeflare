import type { Member } from "@recipeflare/schema";
import { newId } from "@recipeflare/schema";
import {
  type AuthenticationResponseJSON,
  type AuthenticatorTransport,
  generateAuthenticationOptions,
  generateRegistrationOptions,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { isLoopback } from "./dev";
import { base64url } from "./session";

/**
 * Passkeys (docs/sign-in-plan.md §4.1). Reading and checking what a phone sends is left
 * entirely to `@simplewebauthn/server`; this file decides only what to expect: the relying
 * party, the origins, and challenges kept in D1, each used once, for one purpose, within
 * five minutes. The choices follow NoteFlare's (MIT), which signs in the same way.
 */

/** A challenge must be answered within this time, and only once. */
export const CHALLENGE_MS = 5 * 60 * 1000;

/** What a challenge was given for. A challenge for one is refused for another. */
export type ChallengePurpose = "sign-in" | "setup" | "register" | "invite";

/** The purposes a passkey is made for. */
export type MakingPurpose = Exclude<ChallengePurpose, "sign-in">;

const RP_NAME = "Recipeflare";

/**
 * Who passkeys are for, and where a ceremony may come from: the hostname the request
 * came to, so that no hostname is written down anywhere. On localhost the page is served
 * by Vite on another port than the Worker's, so a localhost page's origin is let in too.
 */
export function relyingParty(request: Request): { rpID: string; origins: string[] } {
  const url = new URL(request.url);
  const origins = [url.origin];
  if (isLoopback(url.hostname)) {
    try {
      const page = new URL(request.headers.get("Origin") ?? "");
      if (isLoopback(page.hostname) && !origins.includes(page.origin)) {
        origins.push(page.origin);
      }
    } catch {
      // No Origin: only our own.
    }
  }
  return { rpID: url.hostname, origins };
}

async function keepChallenge(
  db: D1Database,
  challenge: string,
  purpose: ChallengePurpose,
  memberId: string | null,
  inviteId: string | null,
  now: number,
): Promise<void> {
  await db
    .prepare(
      "INSERT INTO auth_challenges (id, challenge, purpose, member_id, invite_id, expires_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
    )
    .bind(
      newId(),
      challenge,
      purpose,
      memberId,
      inviteId,
      new Date(now + CHALLENGE_MS).toISOString(),
    )
    .run();
}

/**
 * Spends a challenge: deleted in the same statement that finds it, so it can never be
 * used twice, whatever comes of the answer. What the library calls with the challenge
 * an answer signed; `spent` holds whom it was for once it has been called.
 */
/** Whom a spent challenge was for, and with which invite. */
type Spent = { memberId: string | null; inviteId: string | null };

function spender(db: D1Database, purpose: ChallengePurpose, now: number) {
  let result: Spent | null = null;
  return {
    get spent(): Spent | null {
      return result;
    },
    check: async (challenge: string): Promise<boolean> => {
      const row = await db
        .prepare(
          "DELETE FROM auth_challenges WHERE challenge = ?1 AND purpose = ?2 AND expires_at > ?3 RETURNING member_id, invite_id",
        )
        .bind(challenge, purpose, new Date(now).toISOString())
        .first<{ member_id: string | null; invite_id: string | null }>();
      result = row ? { memberId: row.member_id, inviteId: row.invite_id } : null;
      return row !== null;
    },
  };
}

/** A member's user handle: what the phone keeps beside the passkey to say whose it is. */
const userHandle = (memberId: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(new TextEncoder().encode(memberId));

/** Options for making a passkey for a member, kept for `purpose`. */
export async function registrationOptions(
  db: D1Database,
  request: Request,
  purpose: MakingPurpose,
  member: { id: string; name: string },
  existing: { credentialId: string; transports: string }[],
  now = Date.now(),
  inviteId: string | null = null,
): Promise<PublicKeyCredentialCreationOptionsJSON> {
  const { rpID } = relyingParty(request);
  const options = await generateRegistrationOptions({
    rpName: RP_NAME,
    rpID,
    userID: userHandle(member.id),
    userName: member.name,
    userDisplayName: member.name,
    attestationType: "none",
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
    excludeCredentials: existing.map((passkey) => ({
      id: passkey.credentialId,
      transports: transportsOf(passkey.transports),
    })),
  });
  await keepChallenge(db, options.challenge, purpose, member.id, inviteId, now);
  return options;
}

/** Options for signing in with any passkey the phone has for this app. */
export async function signInOptions(
  db: D1Database,
  request: Request,
  now = Date.now(),
): Promise<PublicKeyCredentialRequestOptionsJSON> {
  const { rpID } = relyingParty(request);
  const options = await generateAuthenticationOptions({
    rpID,
    userVerification: "required",
    allowCredentials: [],
  });
  await keepChallenge(db, options.challenge, "sign-in", null, null, now);
  return options;
}

export type NewPasskey = {
  /** Whom the challenge was for. */
  memberId: string;
  /** The invite the challenge was given with, for `invite`. */
  inviteId: string | null;
  credentialId: string;
  publicKey: string;
  counter: number;
  transports: string;
  backedUp: boolean;
};

/**
 * Checks a new passkey against a challenge kept for `purpose`. Null when anything is
 * wrong; the library's reason is not passed on, because it can quote what was sent.
 */
export async function checkNewPasskey(
  db: D1Database,
  request: Request,
  purpose: MakingPurpose,
  answer: unknown,
  now = Date.now(),
): Promise<NewPasskey | null> {
  const { rpID, origins } = relyingParty(request);
  const challenge = spender(db, purpose, now);
  try {
    const verified = await verifyRegistrationResponse({
      response: answer as RegistrationResponseJSON,
      expectedChallenge: challenge.check,
      expectedOrigin: origins,
      expectedRPID: rpID,
      requireUserVerification: true,
    });
    const spent = challenge.spent;
    if (!verified.verified || !verified.registrationInfo || !spent?.memberId) {
      return null;
    }
    const info = verified.registrationInfo;
    return {
      memberId: spent.memberId,
      inviteId: spent.inviteId,
      credentialId: info.credential.id,
      publicKey: base64url(info.credential.publicKey),
      counter: info.credential.counter,
      transports: JSON.stringify(info.credential.transports ?? []),
      backedUp: info.credentialBackedUp,
    };
  } catch {
    return null;
  }
}

export type StoredPasskey = {
  credentialId: string;
  publicKey: string;
  counter: number;
  transports: string;
};

/** Checks a sign-in against a sign-in challenge and the passkey it names. The new counter, or null. */
export async function checkSignIn(
  db: D1Database,
  request: Request,
  answer: unknown,
  passkey: StoredPasskey,
  now = Date.now(),
): Promise<{ counter: number } | null> {
  const { rpID, origins } = relyingParty(request);
  const challenge = spender(db, "sign-in", now);
  try {
    const verified = await verifyAuthenticationResponse({
      response: answer as AuthenticationResponseJSON,
      expectedChallenge: challenge.check,
      expectedOrigin: origins,
      expectedRPID: rpID,
      requireUserVerification: true,
      credential: {
        id: passkey.credentialId,
        publicKey: fromBase64url(passkey.publicKey),
        counter: passkey.counter,
        transports: transportsOf(passkey.transports),
      },
    });
    return verified.verified ? { counter: verified.authenticationInfo.newCounter } : null;
  } catch {
    return null;
  }
}

export function fromBase64url(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function transportsOf(json: string): AuthenticatorTransport[] {
  try {
    const parsed: unknown = JSON.parse(json);
    return Array.isArray(parsed)
      ? parsed.filter((value): value is AuthenticatorTransport => typeof value === "string")
      : [];
  } catch {
    return [];
  }
}

/** The name a member's passkey is kept under by their password manager. */
export const passkeyUserName = (member: Pick<Member, "displayName" | "email">) =>
  member.email ?? member.displayName;
