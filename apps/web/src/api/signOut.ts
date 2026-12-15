import type { QueryClient } from "@tanstack/react-query";
import { forgetCookSessions } from "../pages/cook/cookSession";
import { PHOTO_CACHE } from "../sw/rules";
import { SignedOutError } from "./client";
import { signOutOfServer } from "./passkeys";
import { forgetKeptCopy } from "./persist";
import { clearPile, keptPile } from "./pileStore";

/**
 * Signing out (docs/sign-in-plan.md §8.2): the session ends on the server, and the
 * device lets go of what it keeps of the household's, so that a shared computer
 * does not keep it: the recipes' copy, the photos shown, cook mode's ticks, and the
 * pile of photographed cards, which the screen asks about first (`pileWaiting()`).
 * A session that runs out clears nothing: it is the same member who signs in again.
 */

/** Lets go of everything the device keeps of the household's. Never throws. */
export async function clearDevice(queryClient: QueryClient): Promise<void> {
  // Everything but what the install says of itself (`["auth", …]`), which is no one's.
  queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== "auth" });
  queryClient.setQueryData(["auth", "me"], null);
  forgetCookSessions();
  await Promise.all([
    forgetKeptCopy(),
    clearPile().catch(() => {}),
    typeof caches === "undefined"
      ? Promise.resolve()
      : caches.delete(PHOTO_CACHE).then(
          () => {},
          () => {},
        ),
  ]);
}

/**
 * Ends the session (or every session of the member's) and clears the device.
 * Throws as `api()` does when the server could not end it; then nothing is cleared.
 * A session that had already run out counts as ended.
 */
export async function signOut(queryClient: QueryClient, everywhere: boolean): Promise<void> {
  try {
    await signOutOfServer(everywhere);
  } catch (error) {
    if (!(error instanceof SignedOutError) || everywhere) {
      throw error;
    }
  }
  await clearDevice(queryClient);
}

/** How many photographed cards wait on this device, not yet imported. */
export async function pileWaiting(): Promise<number> {
  try {
    return (await keptPile())?.cards.length ?? 0;
  } catch {
    return 0;
  }
}
