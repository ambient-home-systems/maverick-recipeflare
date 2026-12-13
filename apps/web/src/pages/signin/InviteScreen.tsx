import type { InviteInfo } from "@recipeflare/schema";
import { CircleCheck, Info, LogOut, Smartphone } from "lucide-react";
import { useState } from "react";
import { Button } from "../../ui/Button";
import { TextField } from "../../ui/Field";
import { Notice } from "../../ui/Notice";
import { formatDay, localDay } from "../recipe/household";
import { PasskeyStep, useStep } from "./PasskeyStep";
import { SignInFrame } from "./SignInFrame";
import { problemOf, type SignInOutcome } from "./signInOutcome";

export type InviteState =
  | { state: "loading" }
  /** Used, canceled, run out, or never an invite at all: the API does not say which. */
  | { state: "ended" }
  | { state: "open"; info: InviteInfo };

/**
 * An invite (`/invite`, the token after `#`): who invited them, a name for someone new,
 * then the passkey, which signs them in. An invite to add a passkey asks no name.
 *
 * On an iPhone, a link opened from a message opens in Safari, not in the installed app,
 * which keeps cookies of its own. The passkey is made in Safari all the same, so the
 * screen then says to open the app from the Home Screen and sign in, which finds it.
 */
export function InviteScreen({
  invite,
  onAccept,
  signedInAs,
  homeScreenNote = false,
  offline = false,
  unsupported = false,
  today = localDay(),
}: {
  invite: InviteState;
  onAccept: (name?: string) => Promise<SignInOutcome>;
  /** Someone is signed in on this device already: using the invite signs them out here. */
  signedInAs?: { name: string; onSignOut: () => void };
  /** An iPhone's browser, not the installed app: once done, it says to open the app. */
  homeScreenNote?: boolean;
  offline?: boolean;
  unsupported?: boolean;
  today?: string;
}) {
  const [name, setName] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const step = useStep(onAccept);
  const problem = problemOf(step.outcome);

  if (invite.state === "loading") {
    return (
      <SignInFrame title="An invite">
        <p role="status" className="px-4 py-5">
          Opening the invite…
        </p>
      </SignInFrame>
    );
  }

  if (invite.state === "ended") {
    return (
      <SignInFrame title="This invite has ended">
        <p className="px-4 py-5">
          It has been used, canceled, or it ran out after seven days. Ask whoever sent it for a new
          one.
        </p>
      </SignInFrame>
    );
  }

  const { info } = invite;
  const isNew = info.kind === "new";
  const shownName = name ?? info.name ?? "";

  if (step.outcome?.ok && homeScreenNote) {
    return (
      <SignInFrame title={isNew ? `Welcome, ${shownName}` : "Your passkey is made"}>
        <div className="flex flex-col gap-4 px-4 py-5">
          <p className="flex items-start gap-2 font-semibold">
            <CircleCheck aria-hidden="true" size="1.25rem" className="mt-0.5 flex-none" />
            <span>Your passkey is made, and kept in Passwords on this iPhone.</span>
          </p>
          <p>
            Now open Recipeflare from your Home Screen and press{" "}
            <span className="font-semibold">Sign in with a passkey</span>. The app finds the passkey
            you just made.
          </p>
          <p className="flex items-start gap-2 border-t border-rule pt-4 text-sm">
            <Smartphone aria-hidden="true" size="1.125rem" className="mt-px flex-none" />
            <span>
              Not on your Home Screen yet? In Safari, press Share, then Add to Home Screen.
            </span>
          </p>
        </div>
      </SignInFrame>
    );
  }

  const nameMissing =
    checked && isNew && shownName.trim() === ""
      ? "Say what the household should call you."
      : undefined;
  const press = () => {
    setChecked(true);
    if (isNew && shownName.trim() === "") {
      step.clear();
      return;
    }
    void step.press(isNew ? shownName.trim() : undefined);
  };

  return (
    <SignInFrame
      title={isNew ? "You’re invited" : "A new passkey"}
      footer={<p>This invite works once, until {formatDay(info.expiresAt, today)}.</p>}
    >
      <div className="flex flex-col gap-5 px-4 py-5">
        <p className="text-lg">
          {isNew ? (
            <>
              <span className="font-semibold">{info.invitedBy}</span> invited you to{" "}
              <span className="font-semibold">{info.household}</span>’s recipes.
            </>
          ) : (
            <>
              <span className="font-semibold">{info.invitedBy}</span> sent this so that{" "}
              <span className="font-semibold">{info.name}</span> can add a passkey on this device.
            </>
          )}
        </p>
        {signedInAs ? (
          <div className="flex flex-col gap-3">
            <Notice icon={<Info aria-hidden="true" size="1.125rem" />}>
              {signedInAs.name} is signed in on this device. Using the invite signs{" "}
              {signedInAs.name} out here first.
            </Notice>
            <Button
              className="w-full"
              icon={<LogOut aria-hidden="true" size="1.25rem" />}
              onClick={signedInAs.onSignOut}
            >
              Sign {signedInAs.name} out
            </Button>
          </div>
        ) : (
          <>
            {isNew ? (
              <TextField
                label="Your name"
                autoComplete="given-name"
                value={shownName}
                onChange={setName}
                error={problem.field === "name" ? problem.message : nameMissing}
                hint="What the household sees beside what you add."
              />
            ) : null}
            <p>
              A passkey is how you sign in from now on. Your phone or computer keeps it, and asks
              you to confirm it is you, the way it does to unlock.
            </p>
            <PasskeyStep
              label="Make a passkey"
              onPress={press}
              outcome={step.outcome}
              busy={step.busy}
              offline={offline}
              unsupported={unsupported}
            />
          </>
        )}
      </div>
    </SignInFrame>
  );
}
