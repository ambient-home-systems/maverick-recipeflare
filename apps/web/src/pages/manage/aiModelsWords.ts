import type { AiProfileChoice } from "@recipeflare/schema";
import { modelName } from "../report/aiLogWords";

/**
 * The words of the choice of AI models, as plain functions. The screen only
 * lays them out.
 */

/** A set's name as a heading: "standard" is "Standard". */
export const setName = (name: string): string => name.charAt(0).toUpperCase() + name.slice(1);

/**
 * What a set of models is, in a sentence or two: which model reads the cards
 * and which writes recipes up. "Writing up" is every job done on text.
 */
export function setSentence({ models }: AiProfileChoice): string {
  const reader = modelName(models.read);
  const writers = [
    ...new Set([models.build, models.details, models.translate].map((model) => modelName(model))),
  ];
  if (writers.length === 1 && writers[0] === reader) {
    return `${reader} reads the cards and writes the recipes up.`;
  }
  return `${reader} reads the cards. ${writers.join(" and ")} ${
    writers.length === 1 ? "writes" : "write"
  } the recipes up.`;
}

/** What is said once a choice is kept. */
export const savedWords = (name: string): string =>
  `Saved. Imports use ${setName(name)} from now on, those already under way included.`;
