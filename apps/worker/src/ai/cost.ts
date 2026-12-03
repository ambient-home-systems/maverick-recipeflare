import { AI_PROFILES } from "./profiles";

/**
 * What model calls cost, worked out from the tokens each read and wrote and
 * the price beside its model in `profiles.ts`. The gateway works its own
 * figure out the same way, from the same counts; Cloudflare's bill is the
 * last word. In Neurons, the unit Workers AI bills in.
 */

/** The last part of a model's name: `gemma-4-26b-a4b-it` of `@cf/google/gemma-4-26b-a4b-it`. */
const lastPart = (model: string) => model.split("/").at(-1) ?? model;

/**
 * Neurons for a million tokens read and written, from every profile, by model
 * ID and by the last part of it. A call is recorded under the name the
 * service's answer gives the model, which is expected to be the ID it was
 * asked by; the last part is there in case the service leaves off the rest.
 */
const PRICES = new Map(
  Object.values(AI_PROFILES).flatMap((profile) =>
    Object.values(profile.models).flatMap((model) =>
      model.price
        ? [[model.id, model.price] as const, [lastPart(model.id), model.price] as const]
        : [],
    ),
  ),
);

/** Neurons for an audio minute, for each speech model, by ID and by the last part of it. */
const PER_MINUTE = new Map(
  Object.values(AI_PROFILES).flatMap((profile) =>
    Object.values(profile.models).flatMap((model) =>
      model.perMinute !== undefined
        ? [[model.id, model.perMinute] as const, [lastPart(model.id), model.perMinute] as const]
        : [],
    ),
  ),
);

type Counted = {
  model: string;
  inputTokens: number | null;
  outputTokens: number | null;
  audioSeconds?: number | null;
};

/**
 * What one call cost, or null when that is not known: no token counts, or a
 * model with no price. A speech model's cost is worked out from the seconds of
 * audio it was given; it reports no tokens.
 */
export function neuronsOf(call: Counted): number | null {
  const perMinute = PER_MINUTE.get(call.model) ?? PER_MINUTE.get(lastPart(call.model));
  if (perMinute !== undefined) {
    return call.audioSeconds === null || call.audioSeconds === undefined
      ? null
      : (call.audioSeconds / 60) * perMinute;
  }
  const price = PRICES.get(call.model) ?? PRICES.get(lastPart(call.model));
  if (!price || call.inputTokens === null || call.outputTokens === null) {
    return null;
  }
  return (call.inputTokens * price.input + call.outputTokens * price.output) / 1_000_000;
}

/**
 * What a list of calls cost, to the nearest Neuron, and how many of them
 * could not be counted. A call that gave no answer may still have been billed;
 * when the service did not say what it read and wrote, it is one of those.
 */
export function costOf(calls: readonly Counted[]): { neurons: number; uncosted: number } {
  let neurons = 0;
  let uncosted = 0;
  for (const call of calls) {
    const cost = neuronsOf(call);
    if (cost === null) {
      uncosted += 1;
    } else {
      neurons += cost;
    }
  }
  return { neurons: Math.round(neurons), uncosted };
}
