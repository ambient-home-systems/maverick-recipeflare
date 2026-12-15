import { useSyncExternalStore } from "react";

/**
 * Whether the API last said the person is signed in. It is not asked up front:
 * every answer from the API updates it, so a session that runs out is noticed
 * by whichever request meets it first, and one that comes back is noticed too.
 */
let signedOut = false;
/**
 * How the API said so. Access, in front of the app, answers with a redirect to
 * its own sign-in page; the app answers 401 itself. While both sign people in
 * (the cutover, sign-in plan §9), only a 401 means a passkey can sign in again
 * here: a request Access turned away would be turned away again.
 */
export type SignedOutBy = "redirect" | "refused";
let signedOutBy: SignedOutBy | null = null;
const listeners = new Set<() => void>();

function set(next: SignedOutBy | null) {
  if (signedOutBy !== next) {
    signedOutBy = next;
    signedOut = next !== null;
    for (const listener of listeners) {
      listener();
    }
  }
}

export const markSignedOut = (by: SignedOutBy = "refused") => set(by);
export const markSignedIn = () => set(null);

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * How many pages are holding work that exists nowhere else: a pile of
 * photographed cards, an edit not yet saved. While any is, signing in again
 * must not take this page away, so it opens beside it.
 */
let held = 0;
const holdListeners = new Set<() => void>();

/** Says this page holds work that leaving would lose. Call what it returns when that is no longer so. */
export function holdWork(): () => void {
  let released = false;
  held += 1;
  for (const listener of holdListeners) {
    listener();
  }
  return () => {
    if (!released) {
      released = true;
      held -= 1;
      for (const listener of holdListeners) {
        listener();
      }
    }
  };
}

/** True while a page is holding work that leaving would lose. */
export function useWorkHeld(): boolean {
  return useSyncExternalStore(
    (listener) => {
      holdListeners.add(listener);
      return () => holdListeners.delete(listener);
    },
    () => held > 0,
    () => false,
  );
}

/** How the session was found run out, or null while it has not been. */
export function useSignedOutBy(): SignedOutBy | null {
  return useSyncExternalStore(
    subscribe,
    () => signedOutBy,
    () => null,
  );
}

/** True once a request has found the session run out, until one succeeds again. */
export function useSignedOut(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => signedOut,
    () => false,
  );
}
