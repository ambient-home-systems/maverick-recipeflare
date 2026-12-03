import { z } from "zod";
import { Id, LIMITS, Timestamp } from "./primitives";

/**
 * The jobs a model does in an import, as docs/phase-2-plan.md §4 names them.
 * Which model does each is a setting; see the Worker's `ai/profiles.ts`.
 */
export const AiTask = z.enum(["read", "build", "details", "translate", "listen"]);
export type AiTask = z.infer<typeof AiTask>;

/** Why a model call did not give an answer, in words the app can act on. */
export const AiFailureReason = z.enum([
  /** The model could not be reached, timed out or was busy. Trying again later may work. */
  "unavailable",
  /** An allowance is used up: the account's free daily use, its credit, or the gateway's spend limit. */
  "limit",
  /** The model named does not exist, has been retired, or this account may not use it. */
  "model",
  /** The request itself was turned down: too large, or not in a shape the model takes. */
  "request",
  /** The model declined to answer. */
  "refused",
  /** The model answered, and the answer was not what was asked for, twice running. */
  "bad_answer",
  /** A setting names something that does not exist, such as a profile. */
  "settings",
]);
export type AiFailureReason = z.infer<typeof AiFailureReason>;

/** Body of `POST /ai/check`. `model` tries one model by its ID in place of the profile's. */
export const AiCheckRequest = z.object({
  // The check asks a question in words; listening takes audio, and is not checked this way.
  task: AiTask.exclude(["listen"]).default("build"),
  model: z.string().trim().min(1).max(200).optional(),
});
export type AiCheckRequest = z.infer<typeof AiCheckRequest>;

/** How many tokens a call read and wrote, when the model says. */
export const AiUsage = z.object({
  inputTokens: z.int().min(0),
  outputTokens: z.int().min(0),
  /** How many of the tokens written were the model reasoning, when it says. */
  reasoningTokens: z.int().min(0).nullable().default(null),
});
export type AiUsage = z.infer<typeof AiUsage>;

const checked = {
  /** The profile in use, by name. */
  profile: z.string(),
  task: AiTask,
  /** The model that was asked. */
  requested: z.string(),
};

/** What `POST /ai/check` answers: which model answered and how long it took, or why none did. */
export const AiCheckResponse = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    ...checked,
    /** The model that answered, as the service names it. */
    model: z.string(),
    milliseconds: z.int().min(0),
    usage: AiUsage.nullable(),
    /** The gateway's record of the call, to look up in the dashboard. */
    logId: z.string().nullable(),
    /** How many times the model was asked before its answer fitted. */
    tries: z.int().min(1),
  }),
  z.object({
    ok: z.literal(false),
    ...checked,
    reason: AiFailureReason,
    /** Whether an import that failed this way would be tried again by itself. */
    retryable: z.boolean(),
    message: z.string(),
  }),
]);
export type AiCheckResponse = z.infer<typeof AiCheckResponse>;

/**
 * What a model read from one ingredient line the rules could not read: an
 * amount, and the unit, the food and the note in the line's own words. Each
 * has been checked against the line; what the line does not state is null.
 * Names are matched to the household's own with `matchReading()`.
 */
export const IngredientReading = z.object({
  quantity: z.number().positive().nullable(),
  unitName: z.string().nullable(),
  foodName: z.string().nullable(),
  note: z.string(),
});
export type IngredientReading = z.infer<typeof IngredientReading>;

/** How many lines one request may ask a model to read. */
export const AI_LINES_AT_ONCE = 30;

/** Body of `POST /ai/ingredients`: lines as written, for a model to read. */
export const ReadIngredientsRequest = z.object({
  lines: z
    .array(z.string().trim().min(1).max(LIMITS.ingredientTextLength))
    .min(1)
    .max(AI_LINES_AT_ONCE),
});
export type ReadIngredientsRequest = z.infer<typeof ReadIngredientsRequest>;

/**
 * One entry for each line asked about, in order. Null where there is nothing
 * to add: the rules read the line themselves, so no model was asked, or a
 * model was asked and nothing it said could be found in the line.
 */
export const ReadIngredientsResponse = z.object({
  lines: z.array(IngredientReading.nullable()),
});
export type ReadIngredientsResponse = z.infer<typeof ReadIngredientsResponse>;

/** Who asked a model: an import, a comparison run of one, the editor's "Read with AI", or the owner's check. */
export const AiCallSource = z.enum(["import", "comparison", "editor", "check"]);
export type AiCallSource = z.infer<typeof AiCallSource>;

/**
 * One line of the AI log: a call to a model, with what it was for, how long it
 * took and how it ended. Nothing that was asked or answered is in it.
 */
export const AiLogEntry = z.object({
  at: Timestamp,
  source: AiCallSource,
  task: AiTask,
  /** Which wording of the prompt was used: "read-2". Null for the connection check. */
  prompt: z.string().nullable(),
  profile: z.string(),
  model: z.string(),
  milliseconds: z.int().min(0),
  inputTokens: z.int().min(0).nullable(),
  outputTokens: z.int().min(0).nullable(),
  /** For a call that listened to audio: how many seconds of it. A speech model is billed by them. */
  audioSeconds: z.number().min(0).nullable().default(null),
  /** How many times the model was asked before its answer fitted. Nought for a call that gave none. */
  tries: z.int().min(0),
  /** `ok`, `cut_short` for an answer cut off at its limit and kept, or why the call failed. */
  outcome: z.string(),
  /** More about a failure: the service's words, and where a cut-off answer stopped. */
  detail: z.string().nullable(),
  importJobId: Id.nullable(),
});
export type AiLogEntry = z.infer<typeof AiLogEntry>;

/**
 * The job a call was for, as the log groups them: the prompt's name without
 * its version ("read", "build", "lines", "organize", "translate"), or "check".
 */
export function aiJobOf(entry: Pick<AiLogEntry, "prompt">): string {
  return entry.prompt === null ? "check" : entry.prompt.replace(/-\d+$/, "");
}

/**
 * What a Neuron costs past the free allowance: $0.011 for 1,000. Neurons are
 * what Workers AI bills in. From its pricing page, read 2 Dec 2026.
 */
export const DOLLARS_PER_NEURON = 0.011 / 1000;

/** The Neurons Workers AI gives an account each day at no charge, from the same page. */
export const FREE_NEURONS_A_DAY = 10_000;

/** The calls for one job by one model, added up. */
export const AiLogSum = z.object({
  job: z.string(),
  model: z.string(),
  calls: z.int().min(0),
  /** Calls that gave no answer. */
  failed: z.int().min(0),
  /** Answers cut off at their limit of which what was whole was kept. */
  cutShort: z.int().min(0),
  /** The time half the calls came in under, failed ones included. */
  medianMs: z.int().min(0),
  slowestMs: z.int().min(0),
  /** What the calls cost, to the nearest Neuron: those whose cost is known. */
  neurons: z.int().min(0).default(0),
  /** Calls whose cost is not known: no token counts, or a model with no price. */
  uncosted: z.int().min(0).default(0),
});
export type AiLogSum = z.infer<typeof AiLogSum>;

/** Query of `GET /api/v1/ai/log`: how many days back. */
export const AiLogQuery = z.object({ days: z.coerce.number().int().min(1).max(365).default(30) });
export type AiLogQuery = z.infer<typeof AiLogQuery>;

/** Body of `GET /api/v1/ai/log`: the calls of the last days, added up, with the slowest and the latest that failed. */
export const AiLogResponse = z.object({
  since: Timestamp,
  calls: z.int().min(0),
  sums: z.array(AiLogSum),
  /** What every call of the period cost, to the nearest Neuron, and how many could not be counted. */
  neurons: z.int().min(0).default(0),
  uncosted: z.int().min(0).default(0),
  slowest: z.array(AiLogEntry),
  failures: z.array(AiLogEntry),
});
export type AiLogResponse = z.infer<typeof AiLogResponse>;

/** A model as a choice names it: the ID it is asked by, and what a person calls it. */
export const AiModelName = z.object({ id: z.string(), name: z.string() });
export type AiModelName = z.infer<typeof AiModelName>;

/** One set of models the household can choose: the name it is kept by, and the model that does each job. */
export const AiProfileChoice = z.object({
  name: z.string(),
  models: z.record(AiTask, AiModelName),
  /** True when one of its models needs the account to have a paid billing method. */
  paid: z.boolean(),
  /** True when nobody has yet run it on real cards. */
  untried: z.boolean(),
});
export type AiProfileChoice = z.infer<typeof AiProfileChoice>;

/** What `GET /ai/models` and `PUT /ai/models` answer: the sets of models there are, and the one in use. */
export const AiModelsResponse = z.object({
  /** The profile in use, by name. */
  profile: z.string(),
  /** The one chosen in the app. Null when none was: the install's own setting then holds. */
  chosen: z.string().nullable(),
  /** The one in use when none is chosen in the app. */
  fallback: z.string(),
  profiles: z.array(AiProfileChoice),
  /** Whether the member asking may choose. Only the owner may. */
  canChange: z.boolean(),
});
export type AiModelsResponse = z.infer<typeof AiModelsResponse>;

/** Body of `PUT /ai/models`. Null goes back to the install's own setting. */
export const ChooseAiProfileRequest = z.object({
  profile: z.string().trim().min(1).max(100).nullable(),
});
export type ChooseAiProfileRequest = z.infer<typeof ChooseAiProfileRequest>;
