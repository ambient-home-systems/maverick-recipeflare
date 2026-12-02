import { isLoopback } from "../auth/dev";
import { chosenAiProfile } from "../db/settings";
import { AiFailure } from "./failure";
import { AI_PROFILES, DEFAULT_PROFILE } from "./profiles";
import { type AiBinding, type AiRunner, type AiSettings, createAiRunner } from "./runner";
import { standInBinding } from "./standIn";

export { AI_PROFILES, DEFAULT_PROFILE } from "./profiles";
export type { AiAnswer, AiImage, AiRequest, AiRunner, AiSettings } from "./runner";
export { AiFailure };

/**
 * Which profile is in use, and why. The owner's choice in the app comes
 * first; with none, the install's own setting (`AI_PROFILE`); with neither,
 * the default.
 *
 * A choice is checked when it is made, so a stored name that is no profile
 * can only be one a later version took away. It is passed over, not failed
 * on: nobody mistyped it, and every import would stop until someone looked.
 */
export async function profileInUse(
  env: Pick<Env, "DB"> & AiSettings,
): Promise<{ profile: string; chosen: string | null; fallback: string }> {
  const fallback = env.AI_PROFILE?.trim() || DEFAULT_PROFILE;
  const stored = await chosenAiProfile(env.DB);
  const chosen = stored !== null && Object.hasOwn(AI_PROFILES, stored) ? stored : null;
  return { profile: chosen ?? fallback, chosen, fallback };
}

/**
 * The model runner for a request or a queue batch, from the Worker's own
 * binding and settings, under the profile in use. This is the one place
 * `env.AI` is read: everything else is handed the runner.
 *
 * With `AI_MODE=stand-in` the model is a scripted one, for a computer with no
 * Cloudflare account. `url` is the request being answered, when there is one:
 * off localhost the stand-in is refused, as the dev sign-in is.
 */
export async function aiFor(env: Env & AiSettings, url?: string): Promise<AiRunner> {
  const standIn = env.AI_MODE?.trim() === "stand-in";
  if (standIn && url !== undefined && !isLoopback(new URL(url).hostname)) {
    throw new AiFailure("settings", false, "The stand-in model is for localhost only.");
  }
  const settings: AiSettings = { ...env, AI_PROFILE: (await profileInUse(env)).profile };
  // The binding's type ties each model's input to its name. Ours is chosen by a setting.
  return createAiRunner(standIn ? standInBinding : (env.AI as unknown as AiBinding), settings);
}
