import type { Member } from "@recipeflare/schema";
import { useQueryClient } from "@tanstack/react-query";
import {
  getRouteApi,
  Navigate,
  useNavigate,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { useState } from "react";
import {
  acceptInvite,
  passkeysWork,
  refusalOf,
  setUpWithPasskey,
  signInWithPasskey,
} from "../api/passkeys";
import { useAuthState, useInvite, useSignedInMember } from "../api/queries";
import { signOut } from "../api/signOut";
import { useOnline } from "../api/useOnline";
import { Button } from "../ui/Button";
import { Notice } from "../ui/Notice";
import { InviteScreen, type InviteState } from "./signin/InviteScreen";
import { SetupScreen } from "./signin/SetupScreen";
import { SignInFrame } from "./signin/SignInFrame";
import { SignInScreen } from "./signin/SignInScreen";
import type { SignInOutcome } from "./signin/signInOutcome";

/**
 * The pages before sign-in (docs/sign-in-plan.md §8.1): Sign in, Setup and an
 * invite. Each hands its screen the passkey step and, once it is done, takes the
 * member on. On an install that signs in with Access alone they lead nowhere, so
 * they send the page to the list, which Access stands in front of.
 */

/** The page a sign-in comes back to: a path of this app's, never another site's. */
export function safeReturn(raw: unknown): string | undefined {
  if (typeof raw !== "string" || !raw.startsWith("/") || /^\/[/\\]/.test(raw)) {
    return undefined;
  }
  // Coming back to a page before sign-in would ask again.
  return /^\/(sign-in|setup|invite)(?=[/?#]|$)/.test(raw) ? undefined : raw;
}

export function validateSignInSearch(raw: Record<string, unknown>): { return?: string } {
  const back = safeReturn(raw.return);
  return back === undefined ? {} : { return: back };
}

const signInRoute = getRouteApi("/sign-in");

/** Once a passkey has signed someone in: who is now known, everything else is asked again. */
function useSignedIn() {
  const queryClient = useQueryClient();
  const router = useRouter();
  return async (member: Member, back = "/") => {
    queryClient.setQueryData(["lists", "me"], { member });
    queryClient.setQueryData(["auth", "me"], member);
    void queryClient.invalidateQueries({
      predicate: (query) => query.queryKey[0] !== "auth",
    });
    // A whole address, search and all: the page that sent the member here.
    router.history.replace(back);
  };
}

/** The frame the pages before sign-in show while the install is asked how it signs people in. */
function Asking({
  title,
  failed,
  onRetry,
}: {
  title: string;
  failed: boolean;
  onRetry: () => void;
}) {
  return (
    <SignInFrame title={title}>
      <div className="flex flex-col gap-4 px-4 py-5">
        {failed ? (
          <>
            <Notice problem>
              Recipeflare could not be reached. Check the connection and try again.
            </Notice>
            <Button variant="quiet" onClick={onRetry}>
              Try again
            </Button>
          </>
        ) : (
          <p role="status">Opening…</p>
        )}
      </div>
    </SignInFrame>
  );
}

/** Sign in (`/sign-in`), with a passkey. `?return=` is the page to go back to. */
export function SignInPage() {
  const { return: back } = signInRoute.useSearch();
  const auth = useAuthState();
  const online = useOnline();
  const navigate = useNavigate();
  const signedIn = useSignedIn();

  if (auth.data && !auth.data.passkeys) {
    return <Navigate to="/" replace />;
  }
  return (
    <SignInScreen
      onSignIn={async () => {
        const result = await signInWithPasskey();
        if (result.ok) {
          await signedIn(result.member, back);
          return { ok: true };
        }
        return result;
      }}
      needsSetup={auth.data?.needsSetup ? { onSetUp: () => navigate({ to: "/setup" }) } : undefined}
      offline={!online}
      unsupported={!passkeysWork()}
    />
  );
}

/** Setup (`/setup`), with the setup secret: the first owner, or a passkey for the owner. */
export function SetupPage() {
  const auth = useAuthState();
  const online = useOnline();
  const signedIn = useSignedIn();

  if (!auth.data) {
    return (
      <Asking
        title="Set up Recipeflare"
        failed={auth.isError}
        onRetry={() => void auth.refetch()}
      />
    );
  }
  if (!auth.data.passkeys) {
    return <Navigate to="/" replace />;
  }
  return (
    <SetupScreen
      ownerExists={!auth.data.needsSetup}
      notConfigured={!auth.data.setupSecret}
      onSetUp={async (answer) => {
        const result = await setUpWithPasskey(answer);
        if (result.ok) {
          await signedIn(result.member);
          return { ok: true };
        }
        return result;
      }}
      offline={!online}
      unsupported={!passkeysWork()}
    />
  );
}

/**
 * An iPhone's or iPad's browser, not the app on the Home Screen. Its passkey is
 * kept in Passwords all the same, but the app keeps cookies of its own, so it is
 * signed in there by opening it and signing in.
 */
export function inIosBrowser(): boolean {
  if (typeof navigator === "undefined") {
    return false;
  }
  const ios =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    // An iPad asks for the desktop site, and says it is a Mac with a touch screen.
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const installed =
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    window.matchMedia?.("(display-mode: standalone)").matches === true;
  return ios && !installed;
}

/** An invite (`/invite`), its token after `#`, which never reaches the server in a page load. */
export function InvitePage() {
  const token = useRouterState({ select: (state) => state.location.hash }).replace(/^#/, "");
  const invite = useInvite(token);
  const who = useSignedInMember();
  const online = useOnline();
  const queryClient = useQueryClient();
  const signedIn = useSignedIn();
  const [ended, setEnded] = useState(false);
  const [leaving, setLeaving] = useState<string | null>(null);
  const [homeScreenNote] = useState(inIosBrowser);

  if (invite.isError && invite.data === undefined) {
    return <Asking title="An invite" failed onRetry={() => void invite.refetch()} />;
  }

  const state: InviteState =
    token === "" || ended || invite.data === null
      ? { state: "ended" }
      : invite.data === undefined
        ? { state: "loading" }
        : { state: "open", info: invite.data };

  const onAccept = async (name?: string): Promise<SignInOutcome> => {
    const result = await acceptInvite(token, name);
    if (result.ok) {
      if (homeScreenNote) {
        // The screen says to open the app from the Home Screen; this browser stays here.
        queryClient.setQueryData(["auth", "me"], result.member);
        return { ok: true };
      }
      await signedIn(result.member);
      return { ok: true };
    }
    if ("ended" in result) {
      setEnded(true);
      return { ok: false, message: "This invite has ended." };
    }
    return result;
  };

  const member = who.data ?? null;
  return (
    <>
      {leaving ? (
        <div className="px-4 pt-4">
          <Notice problem>{leaving}</Notice>
        </div>
      ) : null}
      <InviteScreen
        invite={state}
        onAccept={onAccept}
        signedInAs={
          member
            ? {
                name: member.displayName,
                onSignOut: () => {
                  setLeaving(null);
                  signOut(queryClient, false).catch((error) => {
                    const refused = refusalOf(error);
                    setLeaving(
                      "message" in refused
                        ? refused.message
                        : "Signing out did not go through. Try again.",
                    );
                  });
                },
              }
            : undefined
        }
        homeScreenNote={homeScreenNote}
        offline={!online}
        unsupported={!passkeysWork()}
      />
    </>
  );
}
