import { useRouterState } from "@tanstack/react-router";
import { LogIn } from "lucide-react";
import { useEffect } from "react";
import { fetchMe, signInAgainUrl } from "../api/client";
import { useSignedOut, useWorkHeld } from "../api/session";

/**
 * Shown across the top of every page once a request has found the sign-in
 * session run out. What is already on screen stays; signing in again comes
 * back to this page.
 *
 * While the page holds work that exists nowhere else (a pile of photographed
 * cards, an edit not yet saved), signing in again opens in a new tab: leaving
 * this one would lose the work, and a phone does not ask first. Coming back
 * to this tab asks the server again, so the band goes once the session is back.
 */
export function SessionNotice() {
  const signedOut = useSignedOut();
  const workHeld = useWorkHeld();
  const here = useRouterState({ select: (state) => state.location.href });

  useEffect(() => {
    if (!signedOut) {
      return;
    }
    // Signed in again in another tab: any answer from the API says so.
    const ask = () => {
      if (document.visibilityState === "visible") {
        void fetchMe().catch(() => {});
      }
    };
    document.addEventListener("visibilitychange", ask);
    window.addEventListener("focus", ask);
    return () => {
      document.removeEventListener("visibilitychange", ask);
      window.removeEventListener("focus", ask);
    };
  }, [signedOut]);

  if (!signedOut) {
    return null;
  }
  return (
    <div
      role="status"
      // First on the page, so on a phone it is the part that clears the notch.
      className="session-notice flex flex-wrap print:hidden items-center gap-x-4 gap-y-1 bg-notice px-4 pt-[max(0.375rem,env(safe-area-inset-top))] pb-1.5 text-sm font-semibold text-on-notice md:pt-1.5"
    >
      <p className="flex min-w-0 flex-1 basis-56 items-start gap-2 py-1">
        <LogIn aria-hidden="true" size="1.125rem" className="mt-px flex-none" />
        <span>
          {workHeld
            ? "You have been signed out. What you have done here is kept while you sign in again in a new tab."
            : "You have been signed out. What is on screen may be out of date."}
        </span>
      </p>
      {/* A plain link, not the router's: it must leave the app for the sign-in page. */}
      <a
        // With work held it comes back to the list, in the new tab; this page stays as it is.
        href={signInAgainUrl(workHeld ? "/" : here)}
        {...(workHeld ? { target: "_blank", rel: "noopener" } : {})}
        className="transition-rf inline-flex min-h-touch flex-none items-center rounded-md border border-rule-strong bg-surface px-4 font-semibold text-ink no-underline hover:bg-surface-sunk"
      >
        {workHeld ? "Sign in again, in a new tab" : "Sign in again"}
      </a>
    </div>
  );
}
