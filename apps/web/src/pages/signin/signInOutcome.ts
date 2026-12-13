import type { Outcome } from "../recipe/household";

/**
 * How a sign-in step went, as a screen shows it: done, a problem with one box (shown
 * under it), or a problem with the whole step (shown in a notice). A handler answers
 * with one and never throws.
 */
export type SignInOutcome =
  | Outcome
  | { ok: false; field: "secret" | "name" | "email"; message: string }
  /** The passkey prompt was closed without a passkey: said quietly, as nothing went wrong. */
  | { ok: false; canceled: true };

/** What a passkey prompt that was closed without a passkey says. Not a problem, so no alarm. */
export const CANCELED =
  "No passkey was used. Try again when you are ready, or use another device that has one.";

/** Where a refusal belongs: under a box, or in the notice. */
export function problemOf(outcome: SignInOutcome | null): {
  field?: "secret" | "name" | "email";
  message?: string;
  canceled?: boolean;
} {
  if (outcome === null || outcome.ok) {
    return {};
  }
  if ("canceled" in outcome) {
    return { canceled: true, message: CANCELED };
  }
  return "field" in outcome
    ? { field: outcome.field, message: outcome.message }
    : { message: outcome.message };
}
