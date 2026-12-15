import type { MeResponse } from "@recipeflare/schema";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { fetchMe, signInAgainUrl } from "../api/client";
import { signInWithPasskey } from "../api/passkeys";
import { useAuthState } from "../api/queries";
import { useSignedOut, useSignedOutBy, useWorkHeld } from "../api/session";
import { pileWaiting } from "../api/signOut";
import { useOnline } from "../api/useOnline";
import { isSignInPage } from "./nav";
import { SignedOutBand, SignInAgainSheet } from "./SignedOutBand";

/**
 * Shown across the top of every page once a request has found the sign-in
 * session run out. What is already on screen stays.
 *
 * Where passkeys sign people in, "Sign in again" opens a sheet over the page and
 * signs in there: nothing is navigated away from, so nothing the page holds is
 * lost. A device that keeps no recipes, on a page with nothing on it, has nothing
 * to show signed out, so it goes to Sign in instead, and comes back here after.
 *
 * Where Access signs people in, or turned this request away in front of the app
 * (as it does while both sign people in, during the cutover), it leads to
 * Access's sign-in page and back. While
 * the page holds work that exists nowhere else (a pile of photographed cards, an
 * edit not yet saved), that opens in a new tab: leaving this one would lose the
 * work, and a phone does not ask first. Coming back to this tab asks the server
 * again, so the band goes once the session is back.
 */
export function SessionNotice() {
  const signedOut = useSignedOut();
  const workHeld = useWorkHeld();
  const online = useOnline();
  const here = useRouterState({ select: (state) => state.location.href });
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  // Asked only once someone is signed out: until then, nobody needs to know.
  const auth = useAuthState(signedOut);
  // Turned away by Access, in front of the app during the cutover: only its own
  // sign-in lets this device through, passkeys or not.
  const by = useSignedOutBy();
  const passkeys = auth.data?.passkeys === true && by === "refused";
  const [sheet, setSheet] = useState(false);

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

  // A device that keeps no recipes: Sign in is the page to show.
  // Sent there once: while the page changes, this band still sees the address it is going to.
  const sent = useRef(false);
  useEffect(() => {
    if (!signedOut) {
      sent.current = false;
      return;
    }
    // Nor a page with work on it: an edit, or a pile of cards, signs in where it is.
    if (
      !passkeys ||
      sent.current ||
      workHeld ||
      isSignInPage(pathname) ||
      keepsRecipes(queryClient)
    ) {
      return;
    }
    sent.current = true;
    let waiting = true;
    void pileWaiting().then((cards) => {
      if (!waiting) {
        return;
      }
      waiting = false;
      if (cards === 0) {
        void navigate({ to: "/sign-in", search: { return: here }, replace: true });
      } else {
        sent.current = false;
      }
    });
    return () => {
      // Not answered yet: whatever comes next asks again.
      if (waiting) {
        waiting = false;
        sent.current = false;
      }
    };
  }, [signedOut, passkeys, workHeld, queryClient, navigate, here, pathname]);

  if (!signedOut) {
    return null;
  }
  if (passkeys) {
    const kept = queryClient.getQueryData<MeResponse>(["lists", "me"]);
    return (
      <>
        <SignedOutBand
          workHeld={workHeld}
          action={{ kind: "passkey", onOpen: () => setSheet(true) }}
        />
        <SignInAgainSheet
          open={sheet}
          onClose={() => setSheet(false)}
          name={kept?.member.displayName}
          offline={!online}
          onSignIn={async () => {
            const result = await signInWithPasskey();
            if (!result.ok) {
              return result;
            }
            queryClient.setQueryData<MeResponse>(["lists", "me"], { member: result.member });
            queryClient.setQueryData(["auth", "me"], result.member);
            setSheet(false);
            // What was asked while signed out is asked again; what is on screen stays meanwhile.
            void queryClient.invalidateQueries({
              predicate: (query) => query.queryKey[0] !== "auth",
            });
            return { ok: true };
          }}
        />
      </>
    );
  }
  return (
    <SignedOutBand
      workHeld={workHeld}
      // With work held it comes back to the list, in the new tab; this page stays as it is.
      action={{ kind: "link", href: signInAgainUrl(workHeld ? "/" : here), newTab: workHeld }}
    />
  );
}

/** Whether the device keeps any recipe, for reading signed out. */
function keepsRecipes(queryClient: ReturnType<typeof useQueryClient>): boolean {
  return queryClient
    .getQueriesData({ queryKey: ["recipes", "one"] })
    .some(([, data]) => data !== undefined);
}
