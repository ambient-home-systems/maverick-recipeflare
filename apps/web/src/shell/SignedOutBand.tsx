import { LogIn } from "lucide-react";
import { useId } from "react";
import { PasskeyStep, useStep } from "../pages/signin/PasskeyStep";
import type { SignInOutcome } from "../pages/signin/signInOutcome";
import { Sheet } from "../ui/Sheet";

const ACTION =
  "transition-rf inline-flex min-h-touch flex-none items-center rounded-md border border-rule-strong bg-surface px-4 font-semibold text-ink no-underline hover:bg-surface-sunk";

/**
 * The band across the top of every page once the session has run out. What is on
 * screen stays. Its way back in is one of two:
 *
 * - `link`: Access's sign-in page, a page load away, opened in a new tab while the
 *   page holds work (the tab that holds it must not be left).
 * - `passkey`: signing in where the page is, in a sheet, with a passkey. Nothing is
 *   navigated away from, so the band says only that the session ran out.
 */
export function SignedOutBand({
  workHeld,
  action,
}: {
  workHeld: boolean;
  action: { kind: "link"; href: string; newTab: boolean } | { kind: "passkey"; onOpen: () => void };
}) {
  const words =
    action.kind === "passkey"
      ? "You have been signed out. Sign in again here: this page stays as it is."
      : workHeld
        ? "You have been signed out. What you have done here is kept while you sign in again in a new tab."
        : "You have been signed out. What is on screen may be out of date.";
  return (
    <div
      role="status"
      // First on the page, so on a phone it is the part that clears the notch.
      className="session-notice flex flex-wrap print:hidden items-center gap-x-4 gap-y-1 bg-notice px-4 pt-[max(0.375rem,env(safe-area-inset-top))] pb-1.5 text-sm font-semibold text-on-notice md:pt-1.5"
    >
      <p className="flex min-w-0 flex-1 basis-56 items-start gap-2 py-1">
        <LogIn aria-hidden="true" size="1.125rem" className="mt-px flex-none" />
        <span>{words}</span>
      </p>
      {action.kind === "passkey" ? (
        <button type="button" onClick={action.onOpen} className={ACTION}>
          Sign in again
        </button>
      ) : (
        // A plain link, not the router's: it must leave the app for the sign-in page.
        <a
          href={action.href}
          {...(action.newTab ? { target: "_blank", rel: "noopener" } : {})}
          className={ACTION}
        >
          {action.newTab ? "Sign in again, in a new tab" : "Sign in again"}
        </a>
      )}
    </div>
  );
}

/**
 * Signing in again where the page is: a sheet over it with the passkey button. On
 * success the page closes the sheet and carries on; nothing on it is lost. Signing in
 * as someone else is not offered here: that is the Sign in page's, after signing out.
 */
export function SignInAgainSheet({
  open,
  onClose,
  onSignIn,
  name,
  offline = false,
}: {
  open: boolean;
  onClose: () => void;
  onSignIn: () => Promise<SignInOutcome>;
  /** Who was signed in, when the device knows. */
  name?: string;
  offline?: boolean;
}) {
  const step = useStep(onSignIn);
  const describedBy = useId();
  return (
    <Sheet
      open={open}
      // Reopened later, the sheet starts afresh: an old refusal is not today's.
      onClose={() => {
        step.clear();
        onClose();
      }}
      title="Sign in again"
      describedBy={describedBy}
    >
      <div className="flex flex-col gap-4 px-4 py-5">
        <p id={describedBy}>
          {name ? `Use ${name}’s passkey` : "Use your passkey"} to carry on. This page stays as it
          is, with everything on it.
        </p>
        <PasskeyStep
          label="Sign in with a passkey"
          onPress={() => void step.press()}
          outcome={step.outcome}
          busy={step.busy}
          offline={offline}
        />
      </div>
    </Sheet>
  );
}
