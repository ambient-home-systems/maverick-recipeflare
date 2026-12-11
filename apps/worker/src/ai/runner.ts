import type { AiTask, AiUsage } from "@recipeflare/schema";
import { z } from "zod";
import { AiFailure, classifyFailure } from "./failure";
import { type AiModel, type AiProfile, profileNamed } from "./profiles";

/**
 * The only code that calls a model. See docs/phase-2-plan.md §4.2.
 *
 * A caller says which task it is doing, gives a prompt and a schema, and gets
 * back a value that fits the schema or an `AiFailure` saying why not. Which
 * model that means, the gateway it goes through, and what counts as worth
 * another try are decided here and nowhere else.
 */

/** Settings the runner reads. Optional: a deploy variable or a local one, never part of wrangler.jsonc. */
export type AiSettings = {
  /** The profile in use. Defaults to `standard`. */
  AI_PROFILE?: string;
  /** The AI Gateway every call goes through. Defaults to `default`, which Cloudflare makes on first use. */
  AI_GATEWAY?: string;
  /** `true` lets the gateway keep what was asked and answered in its logs. Off unless set. */
  AI_LOG_CONTENT?: string;
  /** How many imports may ask a model in a day. Defaults to 100. */
  AI_DAILY_IMPORTS?: string;
  /** `on` lets the owner run saved imports again under another profile. For staging. */
  AI_COMPARE?: string;
  /** `stand-in` swaps the model for a scripted one. For localhost; lives in `.dev.vars`. */
  AI_MODE?: string;
};

/**
 * As much of the Workers AI binding as the runner uses. The binding's own
 * type knows each model's input by name, which a model chosen by a setting
 * cannot satisfy, so the runner speaks to it through this.
 */
export type AiBinding = {
  run(
    model: string,
    inputs: Record<string, unknown>,
    options?: Record<string, unknown>,
  ): Promise<unknown>;
  /** The gateway's record of the last call. */
  aiGatewayLogId?: string | null;
  /** The HTTP status of the last call. */
  lastRequestHttpStatusCode?: number | null;
};

/** A picture for a model to look at. */
export type AiImage = { type: string; bytes: Uint8Array };

export type AiRequest<T> = {
  task: AiTask;
  /** What the model is, and the rules it follows. */
  system: string;
  /** This call's own material. */
  prompt: string;
  /** Which wording of the prompt this is, kept with the job. See `prompts.ts`. */
  promptVersion?: string;
  images?: AiImage[];
  /** What the answer must be. Plain objects, arrays, strings, numbers and nullables only. */
  schema: z.ZodType<T>;
  /** A short name for the schema, which the service asks for: letters, digits and underscores. */
  schemaName: string;
  /** The most the model may write. */
  maxTokens?: number;
  /** One model by ID, in place of the profile's. For the owner's check. */
  model?: string;
  /** One profile by name, in place of the setting's. For a comparison. */
  profile?: string;
  /** How long this call may take, when it is known to need longer than most: reading photographs. */
  timeoutMs?: number;
  /**
   * What to make of an answer that ran to its limit and was cut off: given the
   * text as far as it got, returns as much as is whole, or nothing. What it
   * returns is checked against the schema like any answer. Without it a
   * cut-off answer that is not whole is asked for again.
   */
  salvage?: (text: string) => unknown;
};

export type AiAnswer<T> = {
  value: T;
  task: AiTask;
  profile: string;
  /** The model that was asked. */
  requested: string;
  /** The model that answered, as the service names it. */
  model: string;
  promptVersion: string | null;
  milliseconds: number;
  usage: AiUsage | null;
  logId: string | null;
  /** How many times the model was asked before its answer fitted the schema. */
  tries: number;
  /** True when the answer was cut off at its limit and `salvage` kept what was whole. */
  cutShort?: boolean;
  /** For a call that listened to audio: how many seconds of it, which is what it is billed by. */
  audioSeconds?: number | null;
};

/** A piece of audio to be written down: what a video says (docs/phase-3-plan.md §4.2, `listen`). */
export type AiTranscribeRequest = {
  /** MP3, as the fetcher makes it. */
  audio: Uint8Array;
  /** The language it is in, when the platform said; left out, the model hears which. */
  language?: string | null;
  /** Which wording of the stage this is, kept with the call: a speech model has no prompt. */
  promptVersion?: string;
  /** One profile by name, in place of the setting's. For a comparison. */
  profile?: string;
  timeoutMs?: number;
};

/** What a speech model heard. */
export type AiTranscript = { text: string; language: string | null };

export type AiRunner = {
  /** The profile in use. Throws an `AiFailure` when the setting names none. */
  profile(): AiProfile;
  run<T>(request: AiRequest<T>): Promise<AiAnswer<T>>;
  /** Writes down what a piece of audio says, with the profile's speech model. */
  transcribe(request: AiTranscribeRequest): Promise<AiAnswer<AiTranscript>>;
};

export type AiRunnerOptions = {
  /** How long one call may take before it is given up on. */
  timeoutMs?: number;
  now?: () => number;
};

/** A model that has not answered in this long is not going to. */
const TIMEOUT_MS = 90_000;
const MAX_TOKENS = 4096;
/** An answer that is not the schema is asked for once more, and no more. */
const TRIES = 2;

/** What the service answers with: OpenAI's chat shape, or the older `{ response }`. */
const Output = z.object({
  model: z.string().optional(),
  choices: z
    .array(
      z.object({
        message: z.object({
          content: z.string().nullish(),
          refusal: z.string().nullish(),
        }),
        finish_reason: z.string().nullish(),
      }),
    )
    .optional(),
  response: z.unknown().optional(),
  usage: z
    .object({
      prompt_tokens: z.number().optional(),
      completion_tokens: z.number().optional(),
      completion_tokens_details: z.object({ reasoning_tokens: z.number().nullish() }).nullish(),
    })
    .nullish(),
});

/** An answer that cannot be used, and why. Tried again, then reported. */
class BadAnswer extends Error {}

/** An answer that ran to its limit and stopped mid-way. It carries how far it got, for a caller that can use that. */
class CutShort extends BadAnswer {
  readonly text: string;
  readonly usage: AiUsage | null;

  constructor(text: string, usage: AiUsage | null) {
    super("The model's answer was cut short.");
    this.text = text;
    this.usage = usage;
  }
}

/** How long the end of a text has been going round in circles: the length of the run that repeats, or null. */
function repeatsEvery(text: string): number | null {
  const tail = text.slice(-900);
  for (let period = 1; period <= 300 && period * 3 <= tail.length; period++) {
    let same = true;
    for (let at = tail.length - 1; at >= tail.length - 2 * period; at--) {
      if (tail[at] !== tail[at - period]) {
        same = false;
        break;
      }
    }
    if (same) {
      return period;
    }
  }
  return null;
}

/**
 * Where an answer that was cut off had got to, for whoever looks into it
 * afterwards. It says how long the answer was, which of the fields asked for
 * it was in, and whether its end was white space or going round in circles.
 * `fields` are the schema's own names. Nothing of the answer's words is in it.
 */
export function describeCut(text: string, fields: readonly string[]): string {
  const parts = [`${text.length} characters`];
  let last: string | null = null;
  for (const match of text.matchAll(/"([A-Za-z_][A-Za-z0-9_]*)"\s*:/g)) {
    if (match[1] && fields.includes(match[1])) {
      last = match[1];
    }
  }
  parts.push(last ? `stopped in "${last}"` : "stopped before any field");
  const space = text.length - text.trimEnd().length;
  const period = repeatsEvery(text);
  if (space >= 40) {
    parts.push(`ends in ${space} characters of white space`);
  } else if (period !== null) {
    parts.push(`its end repeats every ${period} characters`);
  }
  return parts.join("; ");
}

/** The names of the fields a schema asks for, at its top level. */
function fieldsOf(schema: z.ZodType): string[] {
  const shape = z.toJSONSchema(schema, { io: "input" }) as { properties?: Record<string, unknown> };
  return Object.keys(shape.properties ?? {});
}

/** The JSON in a model's answer. Some wrap it in a code fence or a sentence, whatever they were told. */
export function jsonIn(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start === -1 || end <= start) {
      throw new BadAnswer("The model's answer was not JSON.");
    }
    try {
      return JSON.parse(text.slice(start, end + 1));
    } catch {
      throw new BadAnswer("The model's answer was not JSON.");
    }
  }
}

function read<T>(raw: unknown, schema: z.ZodType<T>) {
  const output = Output.safeParse(raw);
  if (!output.success) {
    throw new BadAnswer("The model's answer was not in a shape the app knows.");
  }
  const choice = output.data.choices?.[0];
  if (choice?.message.refusal) {
    throw new AiFailure("refused", false, "The model declined to answer.");
  }
  const content = choice ? choice.message.content : output.data.response;
  const used = output.data.usage;
  const usage: AiUsage | null = used
    ? {
        inputTokens: Math.round(used.prompt_tokens ?? 0),
        outputTokens: Math.round(used.completion_tokens ?? 0),
        reasoningTokens:
          typeof used.completion_tokens_details?.reasoning_tokens === "number"
            ? Math.round(used.completion_tokens_details.reasoning_tokens)
            : null,
      }
    : null;
  if (choice?.finish_reason === "length") {
    const text = typeof content === "string" ? content : "";
    // Stopped at its limit, and whole all the same: an answer that fits is an answer.
    let whole: unknown;
    try {
      whole = JSON.parse(text);
    } catch {
      throw new CutShort(text, usage);
    }
    const fits = schema.safeParse(whole);
    if (!fits.success) {
      throw new CutShort(text, usage);
    }
    return { value: fits.data, model: output.data.model ?? null, usage };
  }
  if (content === null || content === undefined || content === "") {
    throw new BadAnswer("The model gave no answer.");
  }
  const value = schema.safeParse(typeof content === "string" ? jsonIn(content) : content);
  if (!value.success) {
    throw new BadAnswer("The model's answer did not fit what was asked for.");
  }
  return { value: value.data, model: output.data.model ?? null, usage };
}

/** Base64, a slice at a time: a photo is too long to spread into one call. */
function base64(bytes: Uint8Array): string {
  let binary = "";
  for (let at = 0; at < bytes.length; at += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }
  return btoa(binary);
}

const dataUrl = (image: AiImage) => `data:${image.type};base64,${base64(image.bytes)}`;

function inputFor<T>(request: AiRequest<T>, model: AiModel): Record<string, unknown> {
  const pictures = (request.images ?? []).map((image) => ({
    type: "image_url",
    image_url: { url: dataUrl(image) },
  }));
  return {
    messages: [
      { role: "system", content: request.system },
      {
        role: "user",
        content:
          pictures.length > 0
            ? [{ type: "text", text: request.prompt }, ...pictures]
            : request.prompt,
      },
    ],
    response_format: {
      type: "json_schema",
      json_schema: {
        name: request.schemaName,
        schema: z.toJSONSchema(request.schema, { io: "input" }),
        strict: true,
      },
    },
    max_completion_tokens: request.maxTokens ?? MAX_TOKENS,
    // The same card should read the same way twice.
    temperature: 0,
    ...model.input,
  };
}

/**
 * The languages the speech model takes, as its own error lists them (11 Dec
 * 2026). It takes a bare code only: YouTube says `en-US`, and the model
 * refused that with 3030, which failed a whole video import.
 */
const SPEECH_LANGUAGES = new Set(
  (
    "af am ar as az ba be bg bn bo br bs ca cs cy da de el en es et eu fa fi fo fr gl gu ha " +
    "haw he hi hr ht hu hy id is it ja jw ka kk km kn ko la lb ln lo lt lv mg mi mk ml mn mr " +
    "ms mt my ne nl nn no oc pa pl ps pt ro ru sa sd si sk sl sn so sq sr su sv sw ta te tg th " +
    "tk tl tr tt uk ur uz vi yi yo yue zh"
  ).split(" "),
);

/**
 * The language to tell the speech model, from what a platform said: `en-US`,
 * `en_GB` and `en-orig` are `en`. One it does not take is left out, and the
 * model hears which it is, as when the platform said nothing.
 */
export function speechLanguage(said: string | null | undefined): string | null {
  const code = said?.trim().toLowerCase().split(/[-_]/)[0] ?? "";
  return SPEECH_LANGUAGES.has(code) ? code : null;
}

/** What a speech model answers with. Its timed pieces and word timings are not needed. */
const Heard = z.object({
  text: z.string(),
  transcription_info: z
    .object({ language: z.string().nullish(), duration: z.number().nullish() })
    .nullish(),
});

/**
 * Builds the runner. `binding` is `env.AI` in the Worker; a test hands in a
 * stand-in, because the real one always calls, and bills, the real service.
 */
export function createAiRunner(
  binding: AiBinding,
  settings: AiSettings,
  options: AiRunnerOptions = {},
): AiRunner {
  const now = options.now ?? Date.now;
  const profile = () => profileNamed(settings.AI_PROFILE);
  const gateway = settings.AI_GATEWAY?.trim() || "default";
  const keepContent = settings.AI_LOG_CONTENT?.trim().toLowerCase() === "true";

  /** The options every call goes through the gateway with. */
  const via = (task: AiTask, profileName: string, timeoutMs: number) => ({
    gateway: {
      id: gateway,
      // Shows in the gateway's log of the call, and can scope a spend limit.
      metadata: { app: "recipeflare", task, profile: profileName },
    },
    // The gateway keeps who was asked, when and at what cost. What was
    // asked and answered is a family's recipe, and is kept only on request.
    extraHeaders: keepContent ? {} : { "cf-aig-collect-log-payload": "false" },
    signal: AbortSignal.timeout(timeoutMs),
  });

  return {
    profile,
    async transcribe(request: AiTranscribeRequest): Promise<AiAnswer<AiTranscript>> {
      const chosen = request.profile ? profileNamed(request.profile) : profile();
      const model = chosen.models.listen;
      const started = now();
      const language = speechLanguage(request.language);
      let raw: unknown;
      try {
        raw = await binding.run(
          model.id,
          {
            audio: base64(request.audio),
            task: "transcribe",
            // Silence is left out, so music under a cook's hands is not written down as words.
            vad_filter: true,
            ...(language ? { language } : {}),
          },
          via("listen", chosen.name, request.timeoutMs ?? options.timeoutMs ?? TIMEOUT_MS),
        );
      } catch (error) {
        throw classifyFailure(error, binding.lastRequestHttpStatusCode);
      }
      const heard = Heard.safeParse(raw);
      if (!heard.success) {
        throw new AiFailure("bad_answer", false, "The speech model's answer could not be used.");
      }
      const info = heard.data.transcription_info;
      return {
        value: { text: heard.data.text.trim(), language: info?.language ?? null },
        task: "listen",
        profile: chosen.name,
        requested: model.id,
        model: model.id,
        promptVersion: request.promptVersion ?? null,
        milliseconds: Math.max(0, Math.round(now() - started)),
        usage: null,
        logId: binding.aiGatewayLogId ?? null,
        tries: 1,
        audioSeconds: typeof info?.duration === "number" ? info.duration : null,
      };
    },
    async run<T>(request: AiRequest<T>): Promise<AiAnswer<T>> {
      const chosen = request.profile ? profileNamed(request.profile) : profile();
      const model: AiModel = request.model
        ? { id: request.model, name: request.model }
        : chosen.models[request.task];
      const input = inputFor(request, model);
      const started = now();
      let last: BadAnswer | null = null;

      for (let attempt = 1; attempt <= TRIES; attempt++) {
        let raw: unknown;
        try {
          raw = await binding.run(
            model.id,
            input,
            via(request.task, chosen.name, request.timeoutMs ?? options.timeoutMs ?? TIMEOUT_MS),
          );
        } catch (error) {
          const failure = classifyFailure(error, binding.lastRequestHttpStatusCode);
          if (failure.reason !== "bad_answer") {
            throw failure;
          }
          last = new BadAnswer(failure.message);
          continue;
        }
        try {
          const answer = read(raw, request.schema);
          return {
            value: answer.value,
            task: request.task,
            profile: chosen.name,
            requested: model.id,
            model: answer.model ?? model.id,
            promptVersion: request.promptVersion ?? null,
            milliseconds: Math.max(0, Math.round(now() - started)),
            usage: answer.usage,
            logId: binding.aiGatewayLogId ?? null,
            tries: attempt,
          };
        } catch (error) {
          if (!(error instanceof BadAnswer)) {
            throw error;
          }
          if (error instanceof CutShort && request.salvage) {
            // The caller may be able to use what is whole of it. Asked again,
            // the same model with the same question runs on in the same way.
            const kept = request.salvage(error.text);
            const fits = kept === undefined ? null : request.schema.safeParse(kept);
            if (fits?.success) {
              return {
                value: fits.data,
                task: request.task,
                profile: chosen.name,
                requested: model.id,
                model: model.id,
                promptVersion: request.promptVersion ?? null,
                milliseconds: Math.max(0, Math.round(now() - started)),
                usage: error.usage,
                logId: binding.aiGatewayLogId ?? null,
                tries: attempt,
                cutShort: true,
              };
            }
          }
          last = error;
        }
      }
      // Twice running. A third try would cost as much and say the same.
      const failure = new AiFailure(
        "bad_answer",
        false,
        last?.message ?? "The model's answer could not be used.",
      );
      if (last instanceof CutShort) {
        failure.detail = describeCut(last.text, fieldsOf(request.schema));
        failure.usage = last.usage;
      }
      throw failure;
    },
  };
}
