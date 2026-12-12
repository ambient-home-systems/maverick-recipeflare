import { CloudOff, Info, KeyRound } from "lucide-react";
import { useState } from "react";
import { Button } from "../../ui/Button";
import { Notice } from "../../ui/Notice";
import { problemOf, type SignInOutcome } from "./signInOutcome";

/**
 * The one press every sign-in page ends with: the passkey. It says how the step went
 * in a notice above the button (a refusal, or a prompt closed without a passkey), and
 * shows the button as working while the phone asks. A refusal that belongs to one
 * box is the page's to show there; this shows only what does not.
 */
export function PasskeyStep({
  label,
  onPress,
  outcome,
  busy,
  offline = false,
  unsupported = false,
}: {
  label: string;
  onPress: () => void;
  outcome: SignInOutcome | null;
  busy: boolean;
  offline?: boolean;
  /** This browser cannot use passkeys: the press is not offered. */
  unsupported?: boolean;
}) {
  const problem = problemOf(outcome);
  return (
    <div className="flex flex-col gap-3">
      {offline ? (
        <Notice icon={<CloudOff aria-hidden="true" size="1.125rem" />}>
          You are offline. Signing in needs a connection.
        </Notice>
      ) : null}
      {unsupported ? (
        <Notice problem>
          This browser cannot use passkeys. Open Recipeflare in Safari on an iPhone, or in Chrome on
          Android or a computer.
        </Notice>
      ) : null}
      {problem.canceled ? (
        <Notice icon={<Info aria-hidden="true" size="1.125rem" />}>{problem.message}</Notice>
      ) : problem.message && !problem.field ? (
        <Notice problem>{problem.message}</Notice>
      ) : null}
      {unsupported ? null : (
        <Button
          className="w-full"
          icon={<KeyRound aria-hidden="true" size="1.25rem" />}
          busy={busy}
          disabled={offline}
          onClick={onPress}
        >
          {label}
        </Button>
      )}
    </div>
  );
}

/** Runs a step's handler once at a time, and keeps how it went. */
export function useStep<T extends unknown[]>(
  run: (...args: T) => Promise<SignInOutcome>,
): {
  busy: boolean;
  outcome: SignInOutcome | null;
  press: (...args: T) => Promise<SignInOutcome | null>;
  clear: () => void;
} {
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<SignInOutcome | null>(null);
  return {
    busy,
    outcome,
    clear: () => setOutcome(null),
    press: async (...args: T) => {
      if (busy) {
        return null;
      }
      setBusy(true);
      setOutcome(null);
      try {
        const result = await run(...args);
        setOutcome(result);
        return result;
      } finally {
        setBusy(false);
      }
    },
  };
}
