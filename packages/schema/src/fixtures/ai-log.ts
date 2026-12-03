import type { AiLogEntry, AiLogResponse, AiModelsResponse } from "../ai";

const READER = "@cf/example/card-reader-1";
const WRITER = "@cf/example/recipe-writer-2";

const call = (changes: Partial<AiLogEntry>): AiLogEntry => ({
  at: "2026-12-01T18:50:00.000Z",
  source: "import",
  task: "read",
  prompt: "read-2",
  profile: "standard",
  model: READER,
  milliseconds: 6200,
  inputTokens: 1100,
  outputTokens: 240,
  audioSeconds: null,
  tries: 1,
  outcome: "ok",
  detail: null,
  importJobId: null,
  ...changes,
});

/**
 * The AI log as the page shows it: the usual jobs, a reading that ran to its
 * limit and was kept, and two calls that failed. The numbers and the model
 * names are invented.
 */
export const fixtureAiLog: AiLogResponse = {
  since: "2026-11-01T19:00:00.000Z",
  calls: 131,
  sums: [
    {
      job: "read",
      model: READER,
      calls: 52,
      failed: 2,
      cutShort: 7,
      medianMs: 6200,
      slowestMs: 184000,
      neurons: 1900,
      uncosted: 1,
    },
    {
      job: "build",
      model: WRITER,
      calls: 50,
      failed: 0,
      cutShort: 0,
      medianMs: 13500,
      slowestMs: 53000,
      neurons: 8600,
      uncosted: 0,
    },
    {
      job: "organize",
      model: WRITER,
      calls: 24,
      failed: 1,
      cutShort: 0,
      medianMs: 2100,
      slowestMs: 9000,
      neurons: 2100,
      uncosted: 0,
    },
    {
      job: "lines",
      model: WRITER,
      calls: 4,
      failed: 0,
      cutShort: 0,
      medianMs: 3400,
      slowestMs: 5200,
      neurons: 120,
      uncosted: 0,
    },
    {
      job: "translate",
      model: WRITER,
      calls: 1,
      failed: 0,
      cutShort: 0,
      medianMs: 8800,
      slowestMs: 8800,
      neurons: 310,
      uncosted: 0,
    },
  ],
  neurons: 13_030,
  uncosted: 1,
  slowest: [
    call({ milliseconds: 184000, outcome: "cut_short", outputTokens: 8000 }),
    call({
      at: "2026-12-01T17:22:00.000Z",
      milliseconds: 180000,
      outcome: "unavailable",
      tries: 0,
      inputTokens: null,
      outputTokens: null,
      detail: "The model took too long to answer.",
    }),
    call({
      at: "2026-11-30T09:14:00.000Z",
      task: "build",
      prompt: "build-2",
      model: WRITER,
      milliseconds: 53000,
      outputTokens: 1750,
    }),
  ],
  failures: [
    call({
      at: "2026-12-01T17:22:00.000Z",
      milliseconds: 180000,
      outcome: "unavailable",
      tries: 0,
      inputTokens: null,
      outputTokens: null,
      detail: "The model took too long to answer.",
    }),
    call({
      at: "2026-12-01T17:08:00.000Z",
      milliseconds: 162000,
      outcome: "bad_answer",
      tries: 0,
      outputTokens: 8000,
      detail:
        'The model\'s answer was cut short. (14210 characters; stopped in "sides"; its end repeats every 23 characters)',
    }),
  ],
};

const named = (id: string, name: string) => ({ id, name });
/** The speech model, the same in every set, as the app's own sets have it. */
const listener = { id: "@cf/example/listener-1", name: "Listener 1" };

const all = (model: { id: string; name: string }) => ({
  read: model,
  build: model,
  details: model,
  translate: model,
  listen: listener,
});
const reader = named(READER, "Card Reader 1");
const writer = named(WRITER, "Recipe Writer 2");

/**
 * The choice of models as the owner sees it: four sets, the first in use and
 * nothing chosen yet, the last one new and needing a paid plan. The sets are
 * kept by the names the sample report uses; the models are invented.
 */
export const fixtureAiModels: AiModelsResponse = {
  profile: "standard",
  chosen: null,
  fallback: "standard",
  profiles: [
    { name: "standard", models: { ...all(writer), read: reader }, paid: false, untried: false },
    { name: "gemma", models: all(reader), paid: false, untried: false },
    { name: "qwen", models: all(writer), paid: false, untried: false },
    {
      name: "newcomer",
      models: all(named("@cf/example/newcomer-3", "Newcomer 3")),
      paid: true,
      untried: true,
    },
  ],
  canChange: true,
};
