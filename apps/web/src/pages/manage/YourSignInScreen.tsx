import type { DeviceSummary, MySignIn, PasskeySummary } from "@recipeflare/schema";
import { ChevronRight, CloudOff, Copy, Info, KeyRound, LogOut, Plus, Trash2 } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { Button, SMALL_BUTTON_CLASS } from "../../ui/Button";
import { DividerLinks } from "../../ui/DividerTabs";
import { Mark, TextField } from "../../ui/Field";
import { EmptyState, Notice } from "../../ui/Notice";
import { Page } from "../../ui/Page";
import { SectionHead } from "../../ui/SectionHead";
import { Sheet } from "../../ui/Sheet";
import { useQuestionFocus } from "../../ui/useQuestionFocus";
import { dayInSentence, localDay, type Outcome } from "../recipe/household";
import { useStep } from "../signin/PasskeyStep";
import { problemOf, type SignInOutcome } from "../signin/signInOutcome";

/** A token just made, shown once. */
export type MadeDevice = { ok: true; token: string } | { ok: false; message: string };

export type YourSignInHandlers = {
  onAddPasskey?: () => Promise<SignInOutcome>;
  onRenamePasskey?: (id: string, name: string) => Promise<Outcome>;
  onRemovePasskey?: (id: string) => Promise<Outcome>;
  /** Given only where device tokens are on. */
  onMakeDevice?: (name: string) => Promise<MadeDevice>;
  onRemoveDevice?: (id: string) => Promise<Outcome>;
  onSignOut?: () => Promise<Outcome>;
  onSignOutEverywhere?: () => Promise<Outcome>;
  /** Puts words on the clipboard; answers whether it could. */
  onCopy?: (text: string) => Promise<boolean>;
};

const ROW =
  "transition-rf flex min-h-touch w-full items-center gap-3 px-4 py-3 text-left text-ink hover:bg-surface-sunk";

/** "Made Dec 1 · Last used Today", or "never used". */
function usedWords(made: string, used: string | null, today: string): string {
  return `Made ${dayInSentence(made, today)} · ${
    used === null ? "Never used" : `Last used ${dayInSentence(used, today)}`
  }`;
}

/** A row that opens a sheet: its name, a line under it, and a chevron. */
function OpenRow({
  name,
  detail,
  mark,
  onOpen,
}: {
  name: string;
  detail: ReactNode;
  mark?: ReactNode;
  onOpen?: () => void;
}) {
  const body = (
    <span className="min-w-0 flex-1">
      <span className="flex flex-wrap items-center gap-2">
        <span className="text-lg font-semibold">{name}</span>
        {mark}
      </span>
      <span className="block text-sm">{detail}</span>
    </span>
  );
  return (
    <li className="border-b border-rule last:border-b-0">
      {onOpen ? (
        <button type="button" className={ROW} onClick={onOpen}>
          {body}
          <ChevronRight aria-hidden="true" size="1.25rem" className="flex-none" />
        </button>
      ) : (
        <div className="flex min-h-touch items-center gap-3 px-4 py-3">{body}</div>
      )}
    </li>
  );
}

/**
 * Your sign-in, in Manage, for every member: their passkeys, the tokens their iPhone
 * Shortcut sends links with, and where they are signed in. It is handed the member's
 * sign-in and a handler for each change; a change it is not handed is not offered.
 * A token is shown once, as it is made, with the steps to put it in the Shortcut.
 */
export function YourSignInScreen({
  data,
  failed = false,
  onRetry,
  offline = false,
  signedOut = false,
  today = localDay(),
  pileCards = 0,
  ...handlers
}: {
  data: MySignIn | null;
  failed?: boolean;
  onRetry?: () => void;
  offline?: boolean;
  signedOut?: boolean;
  today?: string;
  /** Photographed cards waiting on this device, not yet imported: signing out lets them go. */
  pileCards?: number;
} & YourSignInHandlers) {
  const [passkey, setPasskey] = useState<PasskeySummary | null>(null);
  const [device, setDevice] = useState<DeviceSummary | null>(null);
  const [making, setMaking] = useState(false);
  const [leaving, setLeaving] = useState<"here" | "everywhere" | null>(null);
  const adding = useStep(handlers.onAddPasskey ?? (async () => ({ ok: true }) as const));

  return (
    <>
      <DividerLinks
        label="Back to"
        to="/manage"
        links={[{ key: "manage", label: "Manage", stock: "plain" }]}
      />
      <Page joined title="Your sign-in">
        {offline ? (
          <Notice icon={<CloudOff aria-hidden="true" size="1.125rem" className="flex-none" />}>
            You are offline. Your sign-in can be changed once you are back online.
          </Notice>
        ) : null}
        {data === null && signedOut ? (
          <EmptyState title="Sign in to see your sign-in">
            This needs the server, and you have been signed out.
          </EmptyState>
        ) : data === null && failed ? (
          <>
            <Notice problem>Your sign-in could not be loaded.</Notice>
            <EmptyState
              title="Could not load your sign-in"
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
        ) : data === null ? (
          <>
            <p className="sr-only" role="status">
              Loading your sign-in…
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
            <SectionHead title="Passkeys" id="passkeys-head">
              {handlers.onAddPasskey ? (
                <button
                  type="button"
                  className={SMALL_BUTTON_CLASS}
                  disabled={offline || adding.busy}
                  aria-busy={adding.busy || undefined}
                  onClick={() => void adding.press()}
                >
                  <Plus aria-hidden="true" size="1.125rem" />
                  {adding.busy ? "Working…" : "Add a passkey"}
                </button>
              ) : null}
            </SectionHead>
            <AddingNotice outcome={adding.outcome} />
            <p className="px-4 pt-3 text-sm">
              Each phone or computer you sign in on keeps a passkey. One kept by a password manager
              reaches your other devices too.
            </p>
            {data.passkeys.length === 0 ? (
              <p className="px-4 py-3">
                You have no passkey. Until you add one, you need an invite to sign in again.
              </p>
            ) : (
              <ul aria-labelledby="passkeys-head">
                {data.passkeys.map((key) => (
                  <OpenRow
                    key={key.id}
                    name={key.name}
                    mark={key.backedUp ? <Mark>synced</Mark> : null}
                    detail={usedWords(key.createdAt, key.lastUsedAt, today)}
                    onOpen={
                      handlers.onRenamePasskey || handlers.onRemovePasskey
                        ? () => setPasskey(key)
                        : undefined
                    }
                  />
                ))}
              </ul>
            )}

            {handlers.onMakeDevice ? (
              <>
                <SectionHead title="iPhone Shortcut" id="devices-head" className="mt-2">
                  <button
                    type="button"
                    className={SMALL_BUTTON_CLASS}
                    disabled={offline}
                    onClick={() => setMaking(true)}
                  >
                    <Plus aria-hidden="true" size="1.125rem" />
                    Make a token
                  </button>
                </SectionHead>
                <p className="px-4 pt-3 text-sm">
                  The Shortcut sends a link to import with a token of its own. A token can do that
                  and nothing else.
                </p>
                {data.devices.length === 0 ? (
                  <p className="px-4 py-3">No tokens yet.</p>
                ) : (
                  <ul aria-labelledby="devices-head">
                    {data.devices.map((token) => (
                      <OpenRow
                        key={token.id}
                        name={token.name}
                        detail={usedWords(token.createdAt, token.lastUsedAt, today)}
                        onOpen={handlers.onRemoveDevice ? () => setDevice(token) : undefined}
                      />
                    ))}
                  </ul>
                )}
              </>
            ) : null}

            <SectionHead title="Where you’re signed in" id="sessions-head" className="mt-2" />
            <ul aria-labelledby="sessions-head">
              {data.sessions.map((session) => (
                <OpenRow
                  key={session.id}
                  name={session.deviceName}
                  mark={session.current ? <Mark>this device</Mark> : null}
                  detail={`Signed in ${dayInSentence(session.createdAt, today)} · Last used ${dayInSentence(
                    session.lastUsedAt,
                    today,
                  )}`}
                />
              ))}
            </ul>

            {handlers.onSignOut || handlers.onSignOutEverywhere ? (
              // Under the sessions they end, not in a bar: nobody comes here to sign out every time.
              <div className="flex flex-wrap gap-2 border-t border-rule px-4 py-3">
                {handlers.onSignOut ? (
                  <button
                    type="button"
                    className={SMALL_BUTTON_CLASS}
                    disabled={offline}
                    onClick={() => setLeaving("here")}
                  >
                    <LogOut aria-hidden="true" size="1.125rem" />
                    Sign out
                  </button>
                ) : null}
                {handlers.onSignOutEverywhere ? (
                  <button
                    type="button"
                    className={SMALL_BUTTON_CLASS}
                    disabled={offline}
                    onClick={() => setLeaving("everywhere")}
                  >
                    Sign out everywhere
                  </button>
                ) : null}
              </div>
            ) : null}
          </>
        )}
      </Page>

      <PasskeySheet
        passkey={passkey}
        last={data?.passkeys.length === 1}
        offline={offline}
        onClose={() => setPasskey(null)}
        onRename={handlers.onRenamePasskey}
        onRemove={handlers.onRemovePasskey}
      />
      <DeviceSheet
        device={device}
        offline={offline}
        onClose={() => setDevice(null)}
        onRemove={handlers.onRemoveDevice}
      />
      {handlers.onMakeDevice ? (
        <MakeDeviceSheet
          open={making}
          offline={offline}
          onClose={() => setMaking(false)}
          onMake={handlers.onMakeDevice}
          onCopy={handlers.onCopy}
        />
      ) : null}
      <LeaveSheet
        leaving={leaving}
        onClose={() => setLeaving(null)}
        pileCards={pileCards}
        onSignOut={handlers.onSignOut}
        onSignOutEverywhere={handlers.onSignOutEverywhere}
      />
    </>
  );
}

/** How adding a passkey went: done, a prompt closed quietly, or a refusal as a problem. */
function AddingNotice({ outcome }: { outcome: SignInOutcome | null }) {
  const problem = problemOf(outcome);
  if (outcome?.ok) {
    return <Notice>Passkey added. This device signs you in with it from now on.</Notice>;
  }
  if (problem.canceled) {
    return <Notice icon={<Info aria-hidden="true" size="1.125rem" />}>{problem.message}</Notice>;
  }
  return problem.message ? <Notice problem>{problem.message}</Notice> : null;
}

/** Runs one change at a time and keeps its refusal. */
function useChange() {
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  return {
    busy,
    problem,
    reset: () => {
      setBusy(null);
      setProblem(null);
    },
    run: async (what: string, change: () => Promise<Outcome>): Promise<boolean> => {
      setBusy(what);
      setProblem(null);
      const outcome = await change();
      setBusy(null);
      if (!outcome.ok) {
        setProblem(outcome.message);
      }
      return outcome.ok;
    },
  };
}

function PasskeySheet({
  passkey,
  last,
  offline,
  onClose,
  onRename,
  onRemove,
}: {
  passkey: PasskeySummary | null;
  last: boolean;
  offline: boolean;
  onClose: () => void;
  onRename?: (id: string, name: string) => Promise<Outcome>;
  onRemove?: (id: string) => Promise<Outcome>;
}) {
  const [name, setName] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const change = useChange();
  const questionId = useId();
  const focus = useQuestionFocus(confirming ? "remove" : null);
  const close = () => {
    setName(null);
    setConfirming(false);
    change.reset();
    onClose();
  };
  const shown = name ?? passkey?.name ?? "";

  return (
    <Sheet
      open={passkey !== null}
      onClose={close}
      title={confirming ? "Remove this passkey?" : "Passkey"}
      describedBy={confirming ? questionId : undefined}
      footer={
        passkey === null ? null : confirming ? (
          <>
            <Button
              ref={focus.back}
              variant="quiet"
              disabled={change.busy !== null}
              onClick={() => setConfirming(false)}
            >
              Keep it
            </Button>
            <Button
              icon={<Trash2 aria-hidden="true" size="1.25rem" />}
              busy={change.busy === "remove"}
              onClick={() =>
                onRemove &&
                void change.run("remove", () => onRemove(passkey.id)).then((ok) => ok && close())
              }
            >
              Remove passkey
            </Button>
          </>
        ) : (
          <>
            {onRemove ? (
              <Button
                ref={focus.opener("remove")}
                variant="quiet"
                icon={<Trash2 aria-hidden="true" size="1.25rem" />}
                disabled={offline || change.busy !== null}
                onClick={() => setConfirming(true)}
              >
                Remove
              </Button>
            ) : null}
            {onRename ? (
              <Button
                busy={change.busy === "rename"}
                disabled={offline || shown.trim() === ""}
                onClick={() =>
                  void change
                    .run("rename", () => onRename(passkey.id, shown.trim()))
                    .then((ok) => ok && close())
                }
              >
                Save
              </Button>
            ) : null}
          </>
        )
      }
    >
      <div className="flex flex-col gap-4 px-4 py-5">
        {change.problem ? <Notice problem>{change.problem}</Notice> : null}
        {confirming ? (
          <p id={questionId}>
            {last
              ? "It is your last passkey. Without one you cannot sign in again until the owner sends you an invite. "
              : "It stops signing you in at once. "}
            Your phone or password manager still lists it until you delete it there too.
          </p>
        ) : (
          <>
            <TextField
              label="Name"
              value={shown}
              onChange={setName}
              readOnly={!onRename || offline}
              hint="The device or password manager that keeps it."
            />
            {passkey?.backedUp ? (
              <p className="flex items-start gap-2 text-sm">
                <KeyRound aria-hidden="true" size="1.125rem" className="mt-px flex-none" />
                <span>Synced: a password manager keeps it on your other devices too.</span>
              </p>
            ) : null}
          </>
        )}
      </div>
    </Sheet>
  );
}

function DeviceSheet({
  device,
  offline,
  onClose,
  onRemove,
}: {
  device: DeviceSummary | null;
  offline: boolean;
  onClose: () => void;
  onRemove?: (id: string) => Promise<Outcome>;
}) {
  const change = useChange();
  const questionId = useId();
  const close = () => {
    change.reset();
    onClose();
  };
  return (
    <Sheet
      open={device !== null}
      onClose={close}
      title="Remove this token?"
      describedBy={questionId}
      footer={
        device && onRemove ? (
          <>
            <Button variant="quiet" disabled={change.busy !== null} onClick={close}>
              Keep it
            </Button>
            <Button
              icon={<Trash2 aria-hidden="true" size="1.25rem" />}
              busy={change.busy === "remove"}
              disabled={offline}
              onClick={() =>
                void change.run("remove", () => onRemove(device.id)).then((ok) => ok && close())
              }
            >
              Remove token
            </Button>
          </>
        ) : null
      }
    >
      <div className="flex flex-col gap-4 px-4 py-5">
        {change.problem ? <Notice problem>{change.problem}</Notice> : null}
        <p id={questionId}>
          The Shortcut on <span className="font-semibold">{device?.name}</span> stops sending links
          at once. Make a new token to use it again.
        </p>
      </div>
    </Sheet>
  );
}

/**
 * Making a token: the phone it is for, then the token, once, with the steps to put it in
 * the Shortcut. Closing the sheet lets go of it: it cannot be shown again.
 */
function MakeDeviceSheet({
  open,
  offline,
  onClose,
  onMake,
  onCopy,
}: {
  open: boolean;
  offline: boolean;
  onClose: () => void;
  onMake: (name: string) => Promise<MadeDevice>;
  onCopy?: (text: string) => Promise<boolean>;
}) {
  const [name, setName] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean | null>(null);
  const [checked, setChecked] = useState(false);
  const change = useChange();
  const close = () => {
    setName("");
    setToken(null);
    setCopied(null);
    setChecked(false);
    change.reset();
    onClose();
  };
  const header = token === null ? "" : `Bearer ${token}`;
  const make = async () => {
    setChecked(true);
    if (name.trim() === "") {
      return;
    }
    await change.run("make", async () => {
      const made = await onMake(name.trim());
      if (made.ok) {
        setToken(made.token);
        return { ok: true };
      }
      return made;
    });
  };

  return (
    <Sheet
      open={open}
      onClose={close}
      title={token === null ? "A token for a Shortcut" : "Put it in the Shortcut now"}
      footer={
        token === null ? (
          <Button busy={change.busy === "make"} disabled={offline} onClick={() => void make()}>
            Make the token
          </Button>
        ) : (
          <Button onClick={close}>Done</Button>
        )
      }
    >
      <div className="flex flex-col gap-4 px-4 py-5">
        {change.problem ? <Notice problem>{change.problem}</Notice> : null}
        {token === null ? (
          <TextField
            label="Which phone is it for?"
            value={name}
            onChange={setName}
            error={
              checked && name.trim() === ""
                ? "Name the phone, so you know which to remove."
                : undefined
            }
            hint="For example, “Sam’s iPhone”."
          />
        ) : (
          <>
            <p className="font-semibold">
              It is shown only now. If it is lost, remove it and make another.
            </p>
            <div>
              <TextField
                label="Authorization header"
                value={header}
                onChange={() => {}}
                readOnly
                verbatim
              />
              {onCopy ? (
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    className={SMALL_BUTTON_CLASS}
                    onClick={() => void onCopy(header).then(setCopied)}
                  >
                    <Copy aria-hidden="true" size="1.125rem" />
                    Copy
                  </button>
                  <span role="status" className="text-sm font-semibold">
                    {copied === true
                      ? "Copied."
                      : copied === false
                        ? "Could not copy: select it and copy it by hand."
                        : ""}
                  </span>
                </div>
              ) : null}
            </div>
            <ol className="list-decimal space-y-2 pl-6">
              <li>On the iPhone, open Shortcuts and edit Send to Recipeflare.</li>
              <li>
                In <span className="font-semibold">Get Contents of URL</span>, under Headers, set{" "}
                <span className="font-semibold">Authorization</span> to what you copied.
              </li>
              <li>Share a recipe link to the Shortcut to try it. It appears in your imports.</li>
            </ol>
          </>
        )}
      </div>
    </Sheet>
  );
}

function LeaveSheet({
  leaving,
  onClose,
  pileCards,
  onSignOut,
  onSignOutEverywhere,
}: {
  leaving: "here" | "everywhere" | null;
  onClose: () => void;
  pileCards: number;
  onSignOut?: () => Promise<Outcome>;
  onSignOutEverywhere?: () => Promise<Outcome>;
}) {
  const change = useChange();
  const questionId = useId();
  const close = () => {
    change.reset();
    onClose();
  };
  const handler = leaving === "everywhere" ? onSignOutEverywhere : onSignOut;
  return (
    <Sheet
      open={leaving !== null}
      onClose={close}
      title={leaving === "everywhere" ? "Sign out everywhere?" : "Sign out of this device?"}
      describedBy={questionId}
      footer={
        <>
          <Button variant="quiet" disabled={change.busy !== null} onClick={close}>
            Stay signed in
          </Button>
          <Button
            icon={<LogOut aria-hidden="true" size="1.25rem" />}
            busy={change.busy === "leave"}
            onClick={() => handler && void change.run("leave", handler).then((ok) => ok && close())}
          >
            {leaving === "everywhere" ? "Sign out everywhere" : "Sign out"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 px-4 py-5">
        {change.problem ? <Notice problem>{change.problem}</Notice> : null}
        <p id={questionId}>
          {leaving === "everywhere"
            ? "Every phone and computer signed in as you is signed out, this one too, and the recipes kept on this device are cleared. The iPhone Shortcut keeps working: its token is not a sign-in."
            : "The recipes kept on this device for using offline are cleared, so the next person to use it cannot read them. Signing in again brings them back."}
        </p>
        {pileCards > 0 ? (
          // Asked before they go: they are nowhere else, and signing in again does not bring them back.
          <Notice problem>
            {pileCards === 1
              ? "One photographed card is waiting on this device, not yet imported. Signing out deletes it. To keep it, stay signed in and import it first."
              : `${pileCards} photographed cards are waiting on this device, not yet imported. Signing out deletes them. To keep them, stay signed in and import them first.`}
          </Notice>
        ) : null}
      </div>
    </Sheet>
  );
}
