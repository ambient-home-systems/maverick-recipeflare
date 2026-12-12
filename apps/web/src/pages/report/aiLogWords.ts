import {
  type AiLogEntry,
  type AiLogResponse,
  type AiLogSum,
  aiJobOf,
  FREE_NEURONS_A_DAY,
} from "@recipeflare/schema";
import { costWords, tookWords, uncostedWords } from "./reportWords";

/**
 * The AI log's words, as plain functions. The screen only lays them out.
 */

const JOBS: Record<string, string> = {
  read: "Reading a card",
  build: "Writing a recipe up",
  "build-video": "Writing a recipe up from a video",
  method: "Writing a video's steps",
  lines: "Reading ingredient lines",
  organize: "Suggesting organizers",
  translate: "Translating",
  listen: "Listening to a video",
  frames: "Reading words on screen",
  check: "Connection check",
};

/** What a job is called. One the app does not know is called by its own name. */
export const jobName = (job: string): string => JOBS[job] ?? job;

/** A model's own name, without the provider and author in front: "gemma-4-26b-a4b-it". */
export const modelName = (model: string): string => model.split("/").at(-1) || model;

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

/**
 * "52 calls. Usually 6 seconds; the slowest took 3 minutes. 7 ran to their
 * limit and were kept. 2 failed. They cost 9,800 Neurons ($0.11)."
 */
export function sumSentence(sum: AiLogSum): string {
  return [
    `${plural(sum.calls, "call")}.`,
    sum.calls === 1
      ? `It took ${tookWords(sum.medianMs)}.`
      : `Usually ${tookWords(sum.medianMs)}; the slowest took ${tookWords(sum.slowestMs)}.`,
    sum.cutShort > 0
      ? `${sum.cutShort} ran to ${sum.cutShort === 1 ? "its" : "their"} limit and ${sum.cutShort === 1 ? "was" : "were"} kept.`
      : "",
    sum.failed > 0 ? `${sum.failed} failed.` : "",
    sum.neurons > 0 || sum.uncosted === 0
      ? `${sum.calls === 1 ? "It" : "They"} cost ${costWords(sum.neurons)}.`
      : "",
    uncostedWords(sum.uncosted),
  ]
    .filter((part) => part !== "")
    .join(" ");
}

const OUTCOMES: Record<string, string> = {
  ok: "Answered",
  cut_short: "Ran to its limit; what was whole was kept",
  unavailable: "The model could not be reached, or took too long",
  limit: "A limit was reached",
  bad_answer: "The answer could not be used",
  refused: "The model declined",
  model: "The model is not available",
  request: "The model would not take the request",
};

/** How a call ended, in words. */
export const outcomeWords = (entry: Pick<AiLogEntry, "outcome">): string =>
  OUTCOMES[entry.outcome] ?? entry.outcome;

/** "Dec 1, 6:50 PM": when a call was made, in the reader's own time, in American style. */
export const whenWords = (at: string): string =>
  new Date(at).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

/** "Reading a card, with gemma-4-26b-a4b-it": the job a call did and who did it. */
export const callName = (
  entry: Pick<AiLogEntry, "prompt" | "model">,
  nameOf: (model: string) => string = modelName,
): string => `${jobName(aiJobOf(entry))}, with ${nameOf(entry.model)}`;

/**
 * "Together they cost 41,200 Neurons ($0.45). Workers AI gives an account
 * 10,000 Neurons a day at no charge.": what the period's calls cost.
 */
export function periodCostWords(log: Pick<AiLogResponse, "neurons" | "uncosted">): string {
  return [
    log.neurons > 0 || log.uncosted === 0 ? `Together they cost ${costWords(log.neurons)}.` : "",
    uncostedWords(log.uncosted),
    `Workers AI gives an account ${FREE_NEURONS_A_DAY.toLocaleString("en")} Neurons a day at no charge.`,
  ]
    .filter((part) => part !== "")
    .join(" ");
}
