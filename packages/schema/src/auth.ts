import { z } from "zod";
import { Member } from "./lists";
import { Id, Name, Timestamp } from "./primitives";

/**
 * The app's own sign-in (docs/sign-in-plan.md): passkeys, and the sessions they start.
 *
 * What the browser's WebAuthn calls take and give passes through as JSON. These
 * shapes check its outline only; the Worker's WebAuthn library checks the rest.
 */

/** What `GET /auth/state` says to anyone: how this install signs people in, and whether it is set up. */
export const AuthState = z.object({
  /** Whether passkeys sign people in here. False on an install that only has Access. */
  passkeys: z.boolean(),
  /** Whether device tokens (the iPhone Shortcut's) sign in here, so that one can be made. */
  devices: z.boolean(),
  /** True while the install has no members: only setting up is possible. */
  needsSetup: z.boolean(),
  /** Whether the setup secret is set, so that setting up (or the owner's recovery) can work. */
  setupSecret: z.boolean(),
});
export type AuthState = z.infer<typeof AuthState>;

/** Options for `navigator.credentials.create()` or `.get()`, as JSON, handed to the browser as they are. */
export const PasskeyOptions = z.looseObject({ challenge: z.string().min(1) });
export type PasskeyOptions = z.infer<typeof PasskeyOptions>;

/** What the phone answered, as JSON (`PublicKeyCredential.toJSON()`). */
export const PasskeyAnswer = z.looseObject({
  id: z.string().min(1).max(1024),
  rawId: z.string().min(1).max(1024),
  type: z.literal("public-key"),
  response: z.looseObject({ clientDataJSON: z.string().min(1) }),
  clientExtensionResults: z.looseObject({}).default({}),
});
export type PasskeyAnswer = z.infer<typeof PasskeyAnswer>;

/** The setup secret, as typed. Its length is checked against the real one, not here. */
export const SetupSecret = z.string().min(1).max(500);

export const SetupOptionsBody = z.object({
  secret: SetupSecret,
  /** The first owner's name, which their password manager keeps the passkey under. Needed on an empty install. */
  name: Name.optional(),
});
export type SetupOptionsBody = z.infer<typeof SetupOptionsBody>;

/** Finishing setup: the secret again, the owner's name on an empty install, and the passkey. */
export const SetupBody = z.object({
  secret: SetupSecret,
  /** The first owner's name. Ignored when the install already has its owner. */
  name: Name.optional(),
  answer: PasskeyAnswer,
});
export type SetupBody = z.infer<typeof SetupBody>;

export const SignInBody = z.object({ answer: PasskeyAnswer });
export type SignInBody = z.infer<typeof SignInBody>;

/** Signed in: who as. The same as `GET /me`. */
export const SignedIn = z.object({ member: Member });
export type SignedIn = z.infer<typeof SignedIn>;

export const SignOutBody = z.object({
  /** End every session of the member's, this one included. */
  everywhere: z.boolean().default(false),
});
export type SignOutBody = z.infer<typeof SignOutBody>;

/** A passkey as its member sees it. Its keys are never sent. */
export const PasskeySummary = z.object({
  id: Id,
  name: z.string(),
  /** Whether a password manager keeps a copy, so another of the member's devices may have it. */
  backedUp: z.boolean(),
  createdAt: Timestamp,
  lastUsedAt: Timestamp.nullable(),
});
export type PasskeySummary = z.infer<typeof PasskeySummary>;

/** A device signed in. */
export const SessionSummary = z.object({
  id: Id,
  deviceName: z.string(),
  createdAt: Timestamp,
  lastUsedAt: Timestamp,
  /** The session this request came with. */
  current: z.boolean(),
});
export type SessionSummary = z.infer<typeof SessionSummary>;

/** What a device token may do. Only sending a link to import, for now. */
export const DeviceScope = z.enum(["import"]);
export type DeviceScope = z.infer<typeof DeviceScope>;

/** A device token, as its member sees it: never the token. */
export const DeviceSummary = z.object({
  id: Id,
  name: z.string(),
  scope: DeviceScope,
  createdAt: Timestamp,
  /** When it was last used, to the hour. Null for never. */
  lastUsedAt: Timestamp.nullable(),
});
export type DeviceSummary = z.infer<typeof DeviceSummary>;

/** Making a device token: the phone it is for. */
export const DeviceCreate = z.object({ name: Name });
export type DeviceCreate = z.infer<typeof DeviceCreate>;

/** A device token just made, and the token itself, which is not shown again. */
export const DeviceCreated = z.object({ device: DeviceSummary, token: z.string() });
export type DeviceCreated = z.infer<typeof DeviceCreated>;

/** `GET /me/sign-in`: how the member signs in. */
export const MySignIn = z.object({
  passkeys: z.array(PasskeySummary),
  devices: z.array(DeviceSummary),
  sessions: z.array(SessionSummary),
});
export type MySignIn = z.infer<typeof MySignIn>;

export const AddPasskeyBody = z.object({
  answer: PasskeyAnswer,
  /** What to call it. Left out, it is named after the device it was made on. */
  name: Name.optional(),
});
export type AddPasskeyBody = z.infer<typeof AddPasskeyBody>;

export const RenamePasskeyBody = z.object({ name: Name });
export type RenamePasskeyBody = z.infer<typeof RenamePasskeyBody>;

// --- Invites and members (T6.2) ---

/** How long an invite lasts. */
export const INVITE_DAYS = 7;

/** What an invite's page says to whoever opened it, before anything is made. */
export const InviteInfo = z.object({
  /** `new` makes a member; `passkey` adds a passkey to one. */
  kind: z.enum(["new", "passkey"]),
  household: z.string(),
  invitedBy: z.string(),
  /** For `new`, the name the owner put, to start from; for `passkey`, the member's own. */
  name: z.string().nullable(),
  expiresAt: Timestamp,
});
export type InviteInfo = z.infer<typeof InviteInfo>;

/** Asking for a passkey's options with an invite: a new member's name, which their password manager keeps it under. */
export const InviteOptionsBody = z.object({ name: Name.optional() });
export type InviteOptionsBody = z.infer<typeof InviteOptionsBody>;

/** Using an invite: a new member's name, and the passkey. */
export const AcceptInviteBody = z.object({ name: Name.optional(), answer: PasskeyAnswer });
export type AcceptInviteBody = z.infer<typeof AcceptInviteBody>;

/** An invite that is still open, as the owner sees it. Its token is never shown again. */
export const InviteSummary = z.object({
  id: Id,
  /** The member it adds a passkey for, or null for a new member. */
  memberId: Id.nullable(),
  /** Who it is for: the owner's word for a new member, or the member's name. */
  name: z.string().nullable(),
  createdAt: Timestamp,
  expiresAt: Timestamp,
});
export type InviteSummary = z.infer<typeof InviteSummary>;

export const InviteListResponse = z.object({ items: z.array(InviteSummary) });
export type InviteListResponse = z.infer<typeof InviteListResponse>;

/** Making an invite: for a member who needs a passkey, or for someone new, by a name. */
export const InviteCreate = z.object({
  memberId: Id.optional(),
  name: Name.optional(),
});
export type InviteCreate = z.infer<typeof InviteCreate>;

/** An invite just made, and the token for its link, which is not shown again. The app writes the link. */
export const InviteCreated = z.object({ invite: InviteSummary, token: z.string() });
export type InviteCreated = z.infer<typeof InviteCreated>;

/** The address an invite opens, from the app's own origin: the token after `#`, so it is never sent in a page load. */
export function inviteLink(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, "")}/invite#${token}`;
}

/** A member as the owner's list of members shows them. */
export const MemberSummary = Member.extend({
  disabled: z.boolean(),
  passkeys: z.int().min(0),
  /** Their device tokens. */
  devices: z.int().min(0),
  /** When a passkey of theirs last signed in. Null for none, or for a sign-in through Access only. */
  lastSignedInAt: Timestamp.nullable(),
});
export type MemberSummary = z.infer<typeof MemberSummary>;

export const MemberListResponse = z.object({ items: z.array(MemberSummary) });
export type MemberListResponse = z.infer<typeof MemberListResponse>;

/** The owner's change to a member. `email` is the address links are emailed from; null takes it away. */
export const MemberUpdate = z
  .object({
    displayName: Name.optional(),
    email: z.email().trim().toLowerCase().max(254).nullable().optional(),
    disabled: z.boolean().optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: "Say what to change",
  });
export type MemberUpdate = z.infer<typeof MemberUpdate>;

/**
 * A device in words, from its user agent: "Safari on iPhone". Coarse on purpose:
 * enough for a member to tell their phone from their laptop, and no more.
 */
export function deviceName(userAgent: string | null | undefined): string {
  const ua = userAgent ?? "";
  const device = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? /Mobile/.test(ua)
          ? "Android phone"
          : "Android tablet"
        : /CrOS/.test(ua)
          ? "Chromebook"
          : /Macintosh|Mac OS X/.test(ua)
            ? "Mac"
            : /Windows/.test(ua)
              ? "Windows"
              : /Linux/.test(ua)
                ? "Linux"
                : null;
  const browser = /Edg(A|iOS)?\//.test(ua)
    ? "Edge"
    : /Firefox\/|FxiOS\//.test(ua)
      ? "Firefox"
      : /SamsungBrowser\//.test(ua)
        ? "Samsung Internet"
        : /Chrome\/|CriOS\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua) || /iPhone|iPad/.test(ua)
            ? "Safari"
            : null;
  if (device && browser) {
    return `${browser} on ${device}`;
  }
  return device ?? browser ?? "A browser";
}
