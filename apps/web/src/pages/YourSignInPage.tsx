import { useQueryClient } from "@tanstack/react-query";
import { Navigate, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { copyText } from "../api/clipboard";
import { outcomeOf } from "../api/outcome";
import { addPasskey, sentence } from "../api/passkeys";
import { useAuthState, useChangeMySignIn, useMySignIn } from "../api/queries";
import { useSignedOut } from "../api/session";
import { pileWaiting, signOut } from "../api/signOut";
import { useOnline } from "../api/useOnline";
import { YourSignInScreen } from "./manage/YourSignInScreen";

const words = { refused: (error: { message: string }) => sentence(error.message) };

/**
 * Your sign-in (`/manage/sign-in`): the member's passkeys, device tokens and
 * sessions, and signing out, which clears what the device keeps of the
 * household's and goes to Sign in.
 */
export function YourSignInPage() {
  const auth = useAuthState();
  const mine = useMySignIn();
  const change = useChangeMySignIn();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const online = useOnline();
  const signedOut = useSignedOut();
  const [pileCards, setPileCards] = useState(0);

  // Asked as the page opens, so that signing out can say what it would let go.
  useEffect(() => {
    let current = true;
    void pileWaiting().then((count) => current && setPileCards(count));
    return () => {
      current = false;
    };
  }, []);

  if (auth.data && !auth.data.passkeys) {
    return <Navigate to="/manage" replace />;
  }

  const leave = (everywhere: boolean) =>
    outcomeOf(signOut(queryClient, everywhere), words).then((outcome) => {
      if (outcome.ok) {
        void navigate({ to: "/sign-in", replace: true });
      }
      return outcome;
    });

  return (
    <YourSignInScreen
      data={mine.data ?? null}
      failed={mine.isError && !mine.data}
      onRetry={() => void mine.refetch()}
      offline={!online}
      signedOut={signedOut}
      pileCards={pileCards}
      onAddPasskey={async () => {
        const result = await addPasskey();
        void change.settled();
        return result.ok ? { ok: true } : result;
      }}
      onRenamePasskey={(id, name) =>
        outcomeOf(change.renamePasskey.mutateAsync({ id, name }), words)
      }
      onRemovePasskey={(id) => outcomeOf(change.removePasskey.mutateAsync(id), words)}
      onMakeDevice={
        auth.data?.devices
          ? async (name) => {
              let token = "";
              const outcome = await outcomeOf(
                change.makeDevice.mutateAsync(name).then((made) => {
                  token = made.token;
                }),
                words,
              );
              return outcome.ok ? { ok: true, token } : outcome;
            }
          : undefined
      }
      onRemoveDevice={(id) => outcomeOf(change.removeDevice.mutateAsync(id), words)}
      onSignOut={() => leave(false)}
      onSignOutEverywhere={() => leave(true)}
      onCopy={copyText}
    />
  );
}
