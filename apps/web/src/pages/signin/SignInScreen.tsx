import { Button } from "../../ui/Button";
import { PasskeyStep, useStep } from "./PasskeyStep";
import { SignInFrame } from "./SignInFrame";
import type { SignInOutcome } from "./signInOutcome";

/**
 * Sign in (`/sign-in`): the app's name, one button for the passkey, and a word for
 * someone who has none. It says nothing of the household: anyone who finds the address
 * sees it. A refusal or a prompt closed without a passkey goes in a notice. On success
 * the page takes the member on; this screen only asks.
 */
export function SignInScreen({
  onSignIn,
  needsSetup,
  offline = false,
  unsupported = false,
}: {
  onSignIn: () => Promise<SignInOutcome>;
  /** The install has nobody in it yet: it is set up, not signed in to. */
  needsSetup?: { onSetUp: () => void };
  offline?: boolean;
  unsupported?: boolean;
}) {
  const step = useStep(onSignIn);

  if (needsSetup) {
    return (
      <SignInFrame title="Set up Recipeflare">
        <div className="flex flex-col gap-4 px-4 py-5">
          <p>
            This Recipeflare has nobody in it yet. Whoever installed it sets it up first, with the
            setup secret, and then invites everyone else.
          </p>
          <Button className="w-full" onClick={needsSetup.onSetUp}>
            Set it up
          </Button>
        </div>
      </SignInFrame>
    );
  }

  return (
    <SignInFrame
      title="Sign in"
      footer={
        <p>
          <span className="font-semibold">New here?</span> Recipeflare is one household’s own. Ask
          whoever runs it for an invite: it comes as a link.
        </p>
      }
    >
      <div className="flex flex-col gap-4 px-4 py-5">
        <p>
          Use the passkey you made for Recipeflare. Your phone or computer asks you to confirm it is
          you, the way it does to unlock.
        </p>
        <PasskeyStep
          label="Sign in with a passkey"
          onPress={() => void step.press()}
          outcome={step.outcome}
          busy={step.busy}
          offline={offline}
          unsupported={unsupported}
        />
      </div>
    </SignInFrame>
  );
}
