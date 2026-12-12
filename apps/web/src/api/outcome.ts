import type { Outcome } from "../pages/recipe/household";
import { ApiError, SignedOutError } from "./client";

/**
 * How a change went, in words a screen shows as they are. A refusal by the
 * API says why in its own words; anything else says nothing has changed.
 * It never throws.
 */
export async function outcomeOf(
  change: Promise<unknown>,
  words: { refused?: (error: ApiError) => string | null } = {},
): Promise<Outcome> {
  try {
    await change;
    return { ok: true };
  } catch (error) {
    if (error instanceof ApiError) {
      return { ok: false, message: words.refused?.(error) ?? error.message };
    }
    if (error instanceof SignedOutError) {
      return {
        ok: false,
        message: "You are signed out, so nothing has changed. Sign in again first.",
      };
    }
    return {
      ok: false,
      message: "That could not be saved. Check the connection and try again; nothing has changed.",
    };
  }
}
