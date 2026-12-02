import type { AiTask } from "@recipeflare/schema";
import { AiFailure } from "./failure";

/**
 * Which model does which job. See docs/phase-2-plan.md §4.2.
 *
 * A profile names a model for every task. Profiles live here, in code; which
 * one is in use is the `AI_PROFILE` setting. Model IDs are settings, not
 * decisions: the catalog turns over, and the comparison in T2.11 picks the
 * default from real cards.
 */

/** One model, and anything it is always asked with. */
export type AiModel = {
  /** As Workers AI names it (`@cf/...`), or `{author}/{model}` for one reached through the gateway. */
  id: string;
  /** What the model is called, for a person to read: "Gemma 4 26B". */
  name: string;
  /** Extra fields of the request this model wants, such as how hard to reason. */
  input?: Record<string, unknown>;
  /** True when the account must have a paid billing method to use it. */
  paid?: boolean;
  /**
   * What it costs, in Neurons for a million tokens read and a million written,
   * as Workers AI's pricing page gives it. A Neuron is the unit Workers AI
   * bills in; `DOLLARS_PER_NEURON` turns it into dollars. Every model in a
   * profile has one, and a test holds that; a model named by the owner's
   * connection check does not, and its cost is not counted.
   */
  price?: { input: number; output: number };
  /**
   * For a speech model, what an audio minute costs in Neurons, as the pricing
   * page gives it. It is billed by the minute, not by the token.
   */
  perMinute?: number;
};

export type AiProfile = {
  name: string;
  models: Record<AiTask, AiModel>;
  /** True until someone has run it on real cards and looked at what came back. */
  untried?: boolean;
};

// Checked against the catalog on 23 Nov 2026. Both take pictures and a JSON
// Schema, run on Cloudflare and need no paid plan.
// Reasons before it answers unless told not to (`enable_thinking`, on by
// default: its model page, read 24 Nov 2026). Left on, reading a two-sided
// card ran past three minutes. Copying out what is written does not need it.
const GEMMA: AiModel = {
  id: "@cf/google/gemma-4-26b-a4b-it",
  name: "Gemma 4 26B",
  input: { chat_template_kwargs: { enable_thinking: false } },
  // $0.10 and $0.30 for a million tokens (pricing page, read 2 Dec 2026).
  price: { input: 9091, output: 27273 },
};
// Reasons as hard as it can unless told otherwise, which copying out a recipe
// does not need. Even at its lowest effort it wrote three times what a draft
// holds and took most of a minute, so its reasoning is turned off as the
// reader's is (the same switch: its model page, read 24 Nov 2026). The effort
// stays beside it, for a deployment where the switch is not honoured.
const QWEN: AiModel = {
  id: "@cf/qwen/qwen3.8-27b",
  name: "Qwen 3.8 27B",
  input: { reasoning_effort: "low", chat_template_kwargs: { enable_thinking: false } },
  // $0.45 and $3.20 for a million tokens (pricing page, read 2 Dec 2026).
  price: { input: 40909, output: 290909 },
};

// The two below were added on 2 Dec 2026, when the owner asked for more to
// choose from. The catalog was read that day: of its text models these are the
// only others that take pictures, answer to a JSON Schema, can be told not to
// reason and have not been retired. Each reasons at "high" unless told
// otherwise, and its page lists "none" among the levels of `reasoning_effort`.
// The pricing page lists both among the models that need a paid billing
// method. Neither has been run on a real card: the comparison in the import
// report is how a household finds out what one makes of its cards.
const INKLING: AiModel = {
  id: "@cf/thinkingmachines/inkling-2-small",
  name: "Inkling 2 Small",
  input: { reasoning_effort: "none" },
  paid: true,
  // $0.30 and $1.00 for a million tokens (pricing page, read 2 Dec 2026).
  price: { input: 27273, output: 90909 },
};
const DEEPSEEK: AiModel = {
  id: "@cf/deepseek-ai/deepseek-v4.1-flash-1017",
  name: "DeepSeek V4.1 Flash",
  input: { reasoning_effort: "none" },
  paid: true,
  // $0.30 and $1.20 for a million tokens (pricing page, read 2 Dec 2026).
  price: { input: 27273, output: 109091 },
};

// The speech model, the same in every set: it is the only one on Workers AI at
// its price, and it answers to no prompt (docs/phase-3-plan.md §2.2). Read on
// 2 Dec 2026: not deprecated, no longer beta, $0.0005 an audio minute.
const WHISPER: AiModel = {
  id: "@cf/openai/whisper-large-v3-turbo",
  name: "Whisper large v3 turbo",
  perMinute: 46.63,
};

const all = (model: AiModel): Record<AiTask, AiModel> => ({
  read: model,
  build: model,
  details: model,
  translate: model,
  listen: WHISPER,
});

export const AI_PROFILES: Record<string, AiProfile> = {
  /** Pictures to the model that is cheapest to show them to; text to the other. */
  standard: { name: "standard", models: { ...all(QWEN), read: GEMMA } },
  /** One model throughout, so that T2.11 can compare them. */
  gemma: { name: "gemma", models: all(GEMMA) },
  qwen: { name: "qwen", models: all(QWEN) },
  inkling: { name: "inkling", models: all(INKLING), untried: true },
  deepseek: { name: "deepseek", models: all(DEEPSEEK), untried: true },
};

/**
 * Whether a model is told not to reason before it answers, by whichever
 * switch it has. Copying out what is written does not need reasoning, and
 * left to it one card took minutes.
 */
export function toldNotToReason(model: AiModel): boolean {
  // A speech model writes what it hears and does not reason.
  if (model.perMinute !== undefined) {
    return true;
  }
  const kwargs = model.input?.chat_template_kwargs as { enable_thinking?: unknown } | undefined;
  return kwargs?.enable_thinking === false || model.input?.reasoning_effort === "none";
}

export const DEFAULT_PROFILE = "standard";

/**
 * The profile a setting names. A name that is not a profile is refused, not
 * quietly replaced: a mistyped setting should be seen.
 */
export function profileNamed(name: string | undefined): AiProfile {
  const wanted = name?.trim() || DEFAULT_PROFILE;
  const profile = AI_PROFILES[wanted];
  if (!profile) {
    throw new AiFailure("settings", false, `There is no AI profile called "${wanted}".`);
  }
  return profile;
}
