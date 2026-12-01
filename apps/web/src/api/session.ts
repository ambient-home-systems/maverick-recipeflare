import { useSyncExternalStore } from "react";

/**
 * Whether the API last said the person is signed in. It is not asked up front:
 * every answer from the API updates it, so a session that runs out is noticed
 * by whichever request meets it first, and one that comes back is noticed too.
 */
let signedOut = false;
const listeners = new Set<() => void>();

function set(next: boolean) {
  if (signedOut !== next) {
    signedOut = next;
    for (const listener of listeners) {
      listener();
    }
  }
}

export const markSignedOut = () => set(true);
export const markSignedIn = () => set(false);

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

/** True once a request has found the session run out, until one succeeds again. */
export function useSignedOut(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => signedOut,
    () => false,
  );
}
