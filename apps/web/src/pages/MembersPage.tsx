import { inviteLink } from "@recipeflare/schema";
import { Navigate } from "@tanstack/react-router";
import { ApiError } from "../api/client";
import { copyText, shareLink } from "../api/clipboard";
import { outcomeOf } from "../api/outcome";
import { sentence } from "../api/passkeys";
import { useAuthState, useChangeMembers, useInvites, useMe, useMembers } from "../api/queries";
import { useSignedOut } from "../api/session";
import { useOnline } from "../api/useOnline";
import { MembersScreen } from "./manage/MembersScreen";
import type { SignInOutcome } from "./signin/signInOutcome";

const words = { refused: (error: { message: string }) => sentence(error.message) };

/** Which box a refusal of a member's change belongs under, if one. */
function fieldOf(error: ApiError): "name" | "email" | null {
  if (error.code === "duplicate") {
    return "email";
  }
  const path = error.issues[0]?.path?.[0];
  return path === "email" ? "email" : path === "displayName" ? "name" : null;
}

/**
 * Members (`/manage/members`), the owner's: who is in the household, their
 * passkeys and sessions, and invites. Anyone else is sent back to Manage.
 */
export function MembersPage() {
  const me = useMe();
  const auth = useAuthState();
  const owner = me.data?.role === "owner";
  const members = useMembers(owner);
  const invites = useInvites(owner && auth.data?.passkeys === true);
  const change = useChangeMembers();
  const online = useOnline();
  const signedOut = useSignedOut();

  if ((me.data && !owner) || (auth.data && !auth.data.passkeys)) {
    return <Navigate to="/manage" replace />;
  }

  return (
    <MembersScreen
      members={members.data ?? null}
      invites={invites.data ?? null}
      failed={(members.isError && !members.data) || (me.isError && !me.data)}
      onRetry={() => {
        void me.refetch();
        void members.refetch();
        void invites.refetch();
      }}
      offline={!online}
      signedOut={signedOut}
      onInvite={async (wanted) => {
        let token = "";
        const outcome = await outcomeOf(
          change.invite
            .mutateAsync("memberId" in wanted ? { memberId: wanted.memberId } : wanted)
            .then((made) => {
              token = made.token;
            }),
          words,
        );
        return outcome.ok ? { ok: true, link: inviteLink(window.location.origin, token) } : outcome;
      }}
      onCancelInvite={(id) => outcomeOf(change.cancelInvite.mutateAsync(id), words)}
      onUpdate={async (id, { displayName, email }): Promise<SignInOutcome> => {
        try {
          await change.update.mutateAsync({ id, change: { displayName, email } });
          return { ok: true };
        } catch (error) {
          const field = error instanceof ApiError ? fieldOf(error) : null;
          if (error instanceof ApiError && field) {
            return {
              ok: false,
              field,
              message: sentence(error.issues[0]?.message ?? error.message),
            };
          }
          return outcomeOf(Promise.reject(error), words);
        }
      }}
      onSetDisabled={(id, disabled) =>
        outcomeOf(change.update.mutateAsync({ id, change: { disabled } }), words)
      }
      onSignOutMember={(id) => outcomeOf(change.signOut.mutateAsync(id), words)}
      onShare={shareLink()}
      onCopy={copyText}
    />
  );
}
