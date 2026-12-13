import { useState } from "react";
import { TextField } from "../../ui/Field";
import { Notice } from "../../ui/Notice";
import { PasskeyStep, useStep } from "./PasskeyStep";
import { SignInFrame } from "./SignInFrame";
import { problemOf, type SignInOutcome } from "./signInOutcome";

export type SetupAnswer = { secret: string; name?: string };

/**
 * Setup (`/setup`), with the setup secret: on an empty install it makes the first
 * member, the owner, with a passkey; on one that has an owner it adds a passkey to the
 * owner, for an owner who has lost every one. It never makes a second member, and says
 * so. A wrong secret is shown under its box.
 */
export function SetupScreen({
  ownerExists,
  onSetUp,
  notConfigured = false,
  offline = false,
  unsupported = false,
}: {
  /** The install has its owner already: this adds the owner a passkey. */
  ownerExists: boolean;
  onSetUp: (answer: SetupAnswer) => Promise<SignInOutcome>;
  /** The install has no setup secret, or one too short to use. */
  notConfigured?: boolean;
  offline?: boolean;
  unsupported?: boolean;
}) {
  const [secret, setSecret] = useState("");
  const [name, setName] = useState("");
  const [checked, setChecked] = useState(false);
  const step = useStep(onSetUp);
  const problem = problemOf(step.outcome);

  const secretMissing = checked && secret.trim() === "" ? "Paste the setup secret." : undefined;
  const nameMissing =
    checked && !ownerExists && name.trim() === ""
      ? "Say what the household should call you."
      : undefined;

  const press = () => {
    setChecked(true);
    if (secret.trim() === "" || (!ownerExists && name.trim() === "")) {
      step.clear();
      return;
    }
    void step.press(ownerExists ? { secret } : { secret, name: name.trim() });
  };

  return (
    <SignInFrame title={ownerExists ? "A passkey for the owner" : "Set up Recipeflare"}>
      <div className="flex flex-col gap-5 px-4 py-5">
        <p>
          {ownerExists
            ? "For the owner, when every passkey of theirs is lost. The setup secret proves it is you, and the new passkey is added to the owner. It never adds anyone else."
            : notConfigured
              ? "You will be the owner: the one who invites everyone else."
              : "You will be the owner: the one who invites everyone else. The setup secret was chosen when Recipeflare was installed."}
        </p>
        {notConfigured ? (
          <Notice problem>
            This Recipeflare has no setup secret, so it cannot be set up from here. Whoever deploys
            it sets one first: <code>SETUP_SECRET</code>, at least 24 characters.
          </Notice>
        ) : (
          <>
            <TextField
              label="Setup secret"
              type="password"
              verbatim
              autoComplete="off"
              value={secret}
              onChange={setSecret}
              error={problem.field === "secret" ? problem.message : secretMissing}
              hint="Kept with the install’s settings, or in your password manager."
            />
            {ownerExists ? null : (
              <TextField
                label="Your name"
                autoComplete="given-name"
                value={name}
                onChange={setName}
                error={problem.field === "name" ? problem.message : nameMissing}
                hint="What the household sees beside what you add."
              />
            )}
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
