import { useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { fetchMe, signInAgainUrl } from "../api/client";
import { useSignedOut, useWorkHeld } from "../api/session";
import { SignedOutBand } from "./SignedOutBand";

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
    <SignedOutBand
      workHeld={workHeld}
      // With work held it comes back to the list, in the new tab; this page stays as it is.
      action={{ kind: "link", href: signInAgainUrl(workHeld ? "/" : here), newTab: workHeld }}
    />
  );
}
