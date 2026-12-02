import type { AiModelsResponse, AiProfileChoice } from "@recipeflare/schema";
import { modelName } from "../report/aiLogWords";

/**
 * The words of the choice of AI models, as plain functions. The screen only
 * lays them out.
 */

/** The models of a set, each once: the one that reads cards first. */
const namesOf = ({ models }: AiProfileChoice): string[] => [
  ...new Set(
    [models.read, models.build, models.details, models.translate].map((model) => model.name),
  ),
];

/** What a set is called: its models by their own names. "Gemma 4 26B + Qwen 3.8 27B". */
export const setTitle = (set: AiProfileChoice): string => namesOf(set).join(" + ");

/** What a set does, in a sentence or two. "Writing up" is every job done on text. */
export function setSentence({ models }: AiProfileChoice): string {
  const reader = models.read.name;
  const writers = [
    ...new Set([models.build, models.details, models.translate].map((model) => model.name)),
  ];
  if (writers.length === 1 && writers[0] === reader) {
    return "One model reads the cards and writes the recipes up.";
  }
  return `${reader} reads the cards. ${writers.join(" and ")} ${
    writers.length === 1 ? "writes" : "write"
  } the recipes up.`;
}

/** What someone should know before choosing a set, when there is anything. */
export function setCautions(set: Pick<AiProfileChoice, "paid" | "untried">): string {
  return [
    set.paid ? "Needs a paid Workers plan on the Cloudflare account." : "",
    set.untried ? "Not tried on recipe cards yet." : "",
  ]
    .filter((caution) => caution !== "")
    .join(" ");
}

/** What is said once a choice is kept. */
export const savedWords = (title: string): string =>
  `Saved. Imports use ${title} from now on, those already under way included.`;

/**
 * Gives a set's title for the name it is kept by, for a page that is handed
 * only that name, such as the import report. A name with no set, or no sets
 * yet, is shown as it is.
 */
export const titleFor =
  (models: AiModelsResponse | null | undefined) =>
  (kept: string): string => {
    const set = models?.profiles.find((profile) => profile.name === kept);
    return set ? setTitle(set) : kept;
  };

/** Gives a model's own name for its ID. One no set has is shown by the end of its ID. */
export const modelNameFor =
  (models: AiModelsResponse | null | undefined) =>
  (id: string): string => {
    for (const profile of models?.profiles ?? []) {
      const found = Object.values(profile.models).find((model) => model.id === id);
      if (found) {
        return found.name;
      }
    }
    return modelName(id);
  };
