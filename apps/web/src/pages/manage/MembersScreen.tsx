import type { InviteSummary, MemberSummary } from "@recipeflare/schema";
import {
  ChevronRight,
  CloudOff,
  Copy,
  KeyRound,
  LogOut,
  Share,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from "lucide-react";
import { useId, useState } from "react";
import { Button, SMALL_BUTTON_CLASS } from "../../ui/Button";
import { DividerLinks } from "../../ui/DividerTabs";
import { Mark, TextField } from "../../ui/Field";
import { EmptyState, Notice } from "../../ui/Notice";
import { Page } from "../../ui/Page";
import { SectionHead } from "../../ui/SectionHead";
import { Sheet } from "../../ui/Sheet";
import { useQuestionFocus } from "../../ui/useQuestionFocus";
import { dayInSentence, formatDay, localDay, type Outcome } from "../recipe/household";
import { problemOf, type SignInOutcome } from "../signin/signInOutcome";

/** An invite just made: its link, shown once. */
export type MadeInvite = { ok: true; link: string } | { ok: false; message: string };

/** Who an invite is for: someone new, by the owner's word for them, or a member who needs a passkey. */
export type InviteFor = { name?: string } | { memberId: string; name: string };

export type MembersHandlers = {
  onInvite?: (invite: InviteFor) => Promise<MadeInvite>;
  onCancelInvite?: (id: string) => Promise<Outcome>;
  /** A refusal of the name or the address answers with its `field`. */
  onUpdate?: (
    id: string,
    change: { displayName: string; email: string | null },
  ) => Promise<SignInOutcome>;
  onSetDisabled?: (id: string, disabled: boolean) => Promise<Outcome>;
  onSignOutMember?: (id: string) => Promise<Outcome>;
  /** Opens the phone's share sheet with the link; given only where there is one. */
  onShare?: (link: string) => Promise<boolean>;
  onCopy?: (text: string) => Promise<boolean>;
};

const ROW =
  "transition-rf flex min-h-touch w-full items-center gap-3 px-4 py-3 text-left text-ink hover:bg-surface-sunk";

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** "2 passkeys · 1 Shortcut · Signed in today", or "Disabled". */
export function memberLine(member: MemberSummary, today: string): string {
  if (member.disabled) {
    return "Disabled: cannot sign in";
  }
  const parts = [count(member.passkeys, "passkey", "passkeys")];
  if (member.devices > 0) {
    parts.push(count(member.devices, "Shortcut", "Shortcuts"));
  }
  parts.push(
    member.lastSignedInAt === null
      ? "Never signed in"
      : `Signed in ${dayInSentence(member.lastSignedInAt, today)}`,
  );
  return parts.join(" · ");
}

/**
 * Members, in Manage, for the owner: who is in the household and how each signs in,
 * the invites still open, and a way to invite someone or give a member a new passkey.
 * An invite's link is shown once, as it is made, to share or copy. A change the screen
 * is not handed is not offered.
 */
export function MembersScreen({
  members,
  invites,
  failed = false,
  onRetry,
  offline = false,
  signedOut = false,
  today = localDay(),
  ...handlers
}: {
  members: MemberSummary[] | null;
  invites: InviteSummary[] | null;
  failed?: boolean;
  onRetry?: () => void;
  offline?: boolean;
  signedOut?: boolean;
  today?: string;
} & MembersHandlers) {
  // The member open is looked up again on every draw, so the sheet shows a change as it lands.
  const [openId, setOpenId] = useState<string | null>(null);
  const open = members?.find((member) => member.id === openId) ?? null;
  const [inviting, setInviting] = useState<InviteFor | null>(null);
  const [canceling, setCanceling] = useState<string | null>(null);
  const [cancelProblem, setCancelProblem] = useState<string | null>(null);
  const memberNames = new Map((members ?? []).map((member) => [member.id, member.displayName]));

  const cancel = async (id: string) => {
    if (!handlers.onCancelInvite) {
      return;
    }
    setCanceling(id);
    setCancelProblem(null);
    const outcome = await handlers.onCancelInvite(id);
    setCanceling(null);
    if (!outcome.ok) {
      setCancelProblem(outcome.message);
    }
  };

  return (
    <>
      <DividerLinks
        label="Back to"
        to="/manage"
        links={[{ key: "manage", label: "Manage", stock: "plain" }]}
      />
      <Page joined title="Members">
        {offline ? (
          <Notice icon={<CloudOff aria-hidden="true" size="1.125rem" className="flex-none" />}>
            You are offline. Members can be changed once you are back online.
          </Notice>
        ) : null}
        {members === null && signedOut ? (
          <EmptyState title="Sign in to see the members">
            This needs the server, and you have been signed out.
          </EmptyState>
        ) : members === null && failed ? (
          <>
            <Notice problem>The members could not be loaded.</Notice>
            <EmptyState
              title="Could not load the members"
              actions={
                onRetry ? (
                  <Button variant="quiet" onClick={onRetry}>
                    Try again
                  </Button>
                ) : null
              }
            >
              Something went wrong between here and the server. Nothing has been changed.
            </EmptyState>
          </>
        ) : members === null ? (
          <>
            <p className="sr-only" role="status">
              Loading the members…
            </p>
            <ul aria-hidden="true">
              {["a", "b", "c", "d"].map((row) => (
                <li key={row} className="grid gap-2 border-b border-rule px-4 py-3.5">
                  <span className="skeleton h-4 w-2/5" />
                  <span className="skeleton h-3 w-1/2" />
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <ul aria-label="Members">
              {members.map((member) => (
                <li key={member.id} className="border-b border-rule last:border-b-0">
                  <button type="button" className={ROW} onClick={() => setOpenId(member.id)}>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-lg font-semibold">{member.displayName}</span>
                        {member.role === "owner" ? <Mark>owner</Mark> : null}
                      </span>
                      <span className="block text-sm">{memberLine(member, today)}</span>
                    </span>
                    <ChevronRight aria-hidden="true" size="1.25rem" className="flex-none" />
                  </button>
                </li>
              ))}
            </ul>

            <SectionHead title="Open invites" id="invites-head" />
            {cancelProblem ? <Notice problem>{cancelProblem}</Notice> : null}
            {invites === null ? (
              <p className="px-4 py-3">The invites could not be loaded.</p>
            ) : invites.length === 0 ? (
              <p className="px-4 py-3">
                None. An invite that is used or runs out leaves this list.
              </p>
            ) : (
              <ul aria-labelledby="invites-head">
                {invites.map((invite) => {
                  const who =
                    invite.memberId !== null
                      ? `A passkey for ${memberNames.get(invite.memberId) ?? invite.name ?? "a member"}`
                      : invite.name
                        ? `For ${invite.name}`
                        : "For someone new";
                  return (
                    <li
                      key={invite.id}
                      className="flex min-h-touch items-center gap-3 border-b border-rule px-4 py-2 last:border-b-0"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{who}</span>
                        <span className="block text-sm">
                          Works until {formatDay(invite.expiresAt, today)}
                        </span>
                      </span>
                      {handlers.onCancelInvite ? (
                        <button
                          type="button"
                          className={SMALL_BUTTON_CLASS}
                          disabled={offline || canceling !== null}
                          aria-busy={canceling === invite.id || undefined}
                          aria-label={`Cancel the invite: ${who}`}
                          onClick={() => void cancel(invite.id)}
                        >
                          <X aria-hidden="true" size="1.125rem" />
                          {canceling === invite.id ? "Working…" : "Cancel"}
                        </button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}

            {handlers.onInvite ? (
              <div className="bottom-[var(--rf-nav-height)] z-[5] flex flex-wrap gap-2 border-t border-rule-strong bg-surface px-4 py-2.5 [@media(min-height:36rem)]:sticky">
                <Button
                  icon={<UserPlus aria-hidden="true" size="1.25rem" />}
                  disabled={offline}
                  onClick={() => setInviting({})}
                >
                  Invite someone
                </Button>
              </div>
            ) : null}
          </>
        )}
      </Page>

      <MemberSheet
        member={open}
        offline={offline}
        today={today}
        onClose={() => setOpenId(null)}
        onUpdate={handlers.onUpdate}
        onSetDisabled={handlers.onSetDisabled}
        onSignOutMember={handlers.onSignOutMember}
        onInvitePasskey={
          handlers.onInvite
            ? (member) => {
                setOpenId(null);
                setInviting({ memberId: member.id, name: member.displayName });
              }
            : undefined
        }
      />
      {handlers.onInvite ? (
        <InviteSheet
          inviting={inviting}
          offline={offline}
          onClose={() => setInviting(null)}
          onInvite={handlers.onInvite}
          onShare={handlers.onShare}
          onCopy={handlers.onCopy}
        />
      ) : null}
    </>
  );
}

function MemberSheet({
  member,
  today,
  offline,
  onClose,
  onUpdate,
  onSetDisabled,
  onSignOutMember,
  onInvitePasskey,
}: {
  member: MemberSummary | null;
  today: string;
  offline: boolean;
  onClose: () => void;
  onUpdate?: MembersHandlers["onUpdate"];
  onSetDisabled?: MembersHandlers["onSetDisabled"];
  onSignOutMember?: MembersHandlers["onSignOutMember"];
  onInvitePasskey?: (member: MemberSummary) => void;
}) {
  const [name, setName] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [asking, setAsking] = useState<"disable" | "sign-out" | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<SignInOutcome | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const questionId = useId();
  const focus = useQuestionFocus(asking);

  const close = () => {
    setName(null);
    setEmail(null);
    setAsking(null);
    setBusy(null);
    setOutcome(null);
    setDone(null);
    onClose();
  };
  const run = async (what: string, change: () => Promise<SignInOutcome>, said: string) => {
    setBusy(what);
    setOutcome(null);
    setDone(null);
    const result = await change();
    setBusy(null);
    setOutcome(result);
    if (result.ok) {
      setAsking(null);
      setDone(said);
    }
  };

  if (member === null) {
    return (
      <Sheet open={false} onClose={close} title="Member">
        {null}
      </Sheet>
    );
  }
  const shownName = name ?? member.displayName;
  const shownEmail = email ?? member.email ?? "";
  const problem = problemOf(outcome);
  const owner = member.role === "owner";
  const editable = Boolean(onUpdate) && !offline;

  const question =
    asking === "disable"
      ? `${member.displayName} is signed out everywhere and cannot sign in, and their Shortcut stops sending links. Nothing they added is removed, and you can let them back in.`
      : owner
        ? // The owner is the one reading: it is their own sign-out, this device's included.
          "Every phone and computer signed in as you is signed out, this one too, and the recipes kept on this device are cleared. The iPhone Shortcut keeps working: its token is not a sign-in."
        : `Every phone and computer signed in as ${member.displayName} is signed out. Their passkeys still work, so they can sign in again: to keep them out, disable them.`;

  return (
    <Sheet
      open
      onClose={close}
      title={
        asking === "disable"
          ? `Disable ${member.displayName}?`
          : asking === "sign-out"
            ? owner
              ? "Sign out everywhere?"
              : `Sign ${member.displayName} out?`
            : member.displayName
      }
      describedBy={asking ? questionId : undefined}
      footer={
        asking ? (
          <>
            <Button
              ref={focus.back}
              variant="quiet"
              disabled={busy !== null}
              onClick={() => setAsking(null)}
            >
              Go back
            </Button>
            <Button
              icon={
                asking === "disable" ? (
                  <UserX aria-hidden="true" size="1.25rem" />
                ) : (
                  <LogOut aria-hidden="true" size="1.25rem" />
                )
              }
              busy={busy !== null}
              onClick={() =>
                asking === "disable"
                  ? onSetDisabled &&
                    void run(
                      "disable",
                      () => onSetDisabled(member.id, true),
                      `${member.displayName} is disabled.`,
                    )
                  : onSignOutMember &&
                    void run(
                      "sign-out",
                      () => onSignOutMember(member.id),
                      `${member.displayName} is signed out everywhere.`,
                    )
              }
            >
              {asking === "disable" ? "Disable" : "Sign out everywhere"}
            </Button>
          </>
        ) : onUpdate ? (
          <Button
            busy={busy === "save"}
            disabled={!editable}
            onClick={() =>
              void run(
                "save",
                () =>
                  onUpdate(member.id, {
                    displayName: shownName.trim(),
                    email: shownEmail.trim() === "" ? null : shownEmail.trim(),
                  }),
                "Saved.",
              )
            }
          >
            Save
          </Button>
        ) : null
      }
    >
      <div className="flex flex-col gap-4 px-4 py-5">
        {problem.message && !problem.field ? <Notice problem>{problem.message}</Notice> : null}
        {done ? <Notice>{done}</Notice> : null}
        {asking ? (
          <p id={questionId}>{question}</p>
        ) : (
          <>
            <TextField
              label="Name"
              value={shownName}
              onChange={setName}
              readOnly={!editable}
              error={problem.field === "name" ? problem.message : undefined}
            />
            <TextField
              label="Email address"
              value={shownEmail}
              onChange={setEmail}
              readOnly={!editable}
              autoComplete="off"
              verbatim
              error={problem.field === "email" ? problem.message : undefined}
              hint="Links emailed from this address are imported as theirs. Leave it empty for none."
            />
            <div className="flex flex-col items-start gap-2 border-t border-rule pt-4">
              <p className="text-sm">{memberLine(member, today)}</p>
              {onInvitePasskey && !member.disabled ? (
                <button
                  type="button"
                  className={SMALL_BUTTON_CLASS}
                  disabled={offline}
                  onClick={() => onInvitePasskey(member)}
                >
                  <KeyRound aria-hidden="true" size="1.125rem" />
                  {owner
                    ? "An invite for a new passkey"
                    : `Add a passkey for ${member.displayName}`}
                </button>
              ) : null}
              {onSignOutMember && !member.disabled ? (
                <button
                  type="button"
                  className={SMALL_BUTTON_CLASS}
                  disabled={offline}
                  ref={focus.opener("sign-out")}
                  onClick={() => setAsking("sign-out")}
                >
                  <LogOut aria-hidden="true" size="1.125rem" />
                  Sign out everywhere
                </button>
              ) : null}
              {onSetDisabled && !owner ? (
                member.disabled ? (
                  <button
                    // The same place for focus as Disable: it stands where Disable stood.
                    ref={focus.opener("disable")}
                    type="button"
                    className={SMALL_BUTTON_CLASS}
                    disabled={offline || busy !== null}
                    aria-busy={busy === "enable" || undefined}
                    onClick={() =>
                      void run(
                        "enable",
                        () => onSetDisabled(member.id, false),
                        `${member.displayName} can sign in again.`,
                      )
                    }
                  >
                    <UserCheck aria-hidden="true" size="1.125rem" />
                    {busy === "enable" ? "Working…" : "Let them sign in again"}
                  </button>
                ) : (
                  <button
                    type="button"
                    className={SMALL_BUTTON_CLASS}
                    disabled={offline}
                    ref={focus.opener("disable")}
                    onClick={() => setAsking("disable")}
                  >
                    <UserX aria-hidden="true" size="1.125rem" />
                    Disable
                  </button>
                )
              ) : null}
              {owner ? <p className="text-sm">The owner cannot be disabled.</p> : null}
            </div>
          </>
        )}
      </div>
    </Sheet>
  );
}

/**
 * Inviting: who it is for, then the link, once, to share or copy. Closing the sheet
 * lets go of the link; the invite stays in the list until it is used, canceled or runs out.
 */
function InviteSheet({
  inviting,
  offline,
  onClose,
  onInvite,
  onShare,
  onCopy,
}: {
  inviting: InviteFor | null;
  offline: boolean;
  onClose: () => void;
  onInvite: (invite: InviteFor) => Promise<MadeInvite>;
  onShare?: (link: string) => Promise<boolean>;
  onCopy?: (text: string) => Promise<boolean>;
}) {
  const [name, setName] = useState("");
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const close = () => {
    setName("");
    setLink(null);
    setBusy(false);
    setProblem(null);
    setSaid(null);
    onClose();
  };
  const forMember = inviting !== null && "memberId" in inviting ? inviting : null;
  const make = async () => {
    if (inviting === null) {
      return;
    }
    setBusy(true);
    setProblem(null);
    const made = await onInvite(forMember ?? (name.trim() ? { name: name.trim() } : {}));
    setBusy(false);
    if (made.ok) {
      setLink(made.link);
    } else {
      setProblem(made.message);
    }
  };

  return (
    <Sheet
      open={inviting !== null}
      onClose={close}
      title={
        link !== null
          ? "Send the link now"
          : forMember
            ? `A passkey for ${forMember.name}`
            : "Invite someone"
      }
      footer={
        link === null ? (
          <Button
            icon={<UserPlus aria-hidden="true" size="1.25rem" />}
            busy={busy}
            disabled={offline}
            onClick={() => void make()}
          >
            Make the invite
          </Button>
        ) : (
          <Button onClick={close}>Done</Button>
        )
      }
    >
      <div className="flex flex-col gap-4 px-4 py-5">
        {problem ? <Notice problem>{problem}</Notice> : null}
        {link === null ? (
          forMember ? (
            <p>
              {forMember.name} opens the link on the phone or computer that needs a passkey and
              makes one there. Their other passkeys keep working.
            </p>
          ) : (
            <>
              <p>
                The invite is a link. Whoever opens it first joins the household with a passkey of
                their own.
              </p>
              <TextField
                label="Their name (optional)"
                value={name}
                onChange={setName}
                hint="Filled in for them, and shown in your list of open invites."
              />
            </>
          )
        ) : (
          <>
            <p className="font-semibold">
              It is shown only now. It works once, for seven days. Send it only to{" "}
              {forMember ? forMember.name : "the person it is for"}.
            </p>
            <TextField label="Invite link" value={link} onChange={() => {}} readOnly verbatim />
            <div className="flex flex-wrap items-center gap-3">
              {onShare ? (
                <button
                  type="button"
                  className={SMALL_BUTTON_CLASS}
                  onClick={() =>
                    void onShare(link).then((shared) => setSaid(shared ? "Shared." : null))
                  }
                >
                  <Share aria-hidden="true" size="1.125rem" />
                  Share
                </button>
              ) : null}
              {onCopy ? (
                <button
                  type="button"
                  className={SMALL_BUTTON_CLASS}
                  onClick={() =>
                    void onCopy(link).then((copied) =>
                      setSaid(
                        copied ? "Copied." : "Could not copy: select the link and copy it by hand.",
                      ),
                    )
                  }
                >
                  <Copy aria-hidden="true" size="1.125rem" />
                  Copy
                </button>
              ) : null}
              <span role="status" className="text-sm font-semibold">
                {said ?? ""}
              </span>
            </div>
          </>
        )}
      </div>
    </Sheet>
  );
}
