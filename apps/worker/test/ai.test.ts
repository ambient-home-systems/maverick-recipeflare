import { env } from "cloudflare:workers";
import { AiCheckResponse, ErrorBody } from "@recipeflare/schema";
import { beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { costOf, neuronsOf } from "../src/ai/cost";
import { AiFailure, classifyFailure } from "../src/ai/failure";
import { loggedRunner } from "../src/ai/log";
import { AI_PROFILES, profileNamed, toldNotToReason } from "../src/ai/profiles";
import { createAiRunner, describeCut, jsonIn, speechLanguage } from "../src/ai/runner";
import { aiLog } from "../src/db/aiCalls";
import { chatAnswer, signedIn, standInBinding } from "./helpers";

/**
 * The model runner, with a stand-in for the Workers AI binding. Nothing here
 * reaches a model: the real binding always calls, and bills, the real service.
 */

const Sum = z.object({ word: z.string(), sum: z.number() });
const ASK = {
  task: "build" as const,
  system: "Answer in JSON.",
  prompt: "Give the word ready and the sum of 2 and 3.",
  schema: Sum,
  schemaName: "sum",
};
const GOOD = { word: "ready", sum: 5 };

/** An error as the binding throws it: the service's code, then its words. */
const upstream = (message: string) => {
  const error = new Error(message);
  error.name = "InferenceUpstreamError";
  return error;
};

async function failureOf(work: Promise<unknown>): Promise<AiFailure> {
  const error = await work.then(
    () => null,
    (thrown: unknown) => thrown,
  );
  expect(error).toBeInstanceOf(AiFailure);
  return error as AiFailure;
}

describe("profiles", () => {
  it("names a model for every task", () => {
    for (const profile of Object.values(AI_PROFILES)) {
      for (const task of ["read", "build", "details", "translate"] as const) {
        expect(profile.models[task].id, `${profile.name} ${task}`).toMatch(/^@cf\/.+\/.+/);
      }
    }
  });

  it("uses the standard profile when none is set", () => {
    expect(profileNamed(undefined).name).toBe("standard");
    expect(profileNamed("  ").name).toBe("standard");
    expect(profileNamed("gemma").name).toBe("gemma");
  });

  it("refuses a name that is not a profile, not quietly using another", () => {
    expect(() => profileNamed("gemmma")).toThrow(AiFailure);
  });
});

describe("asking a model", () => {
  it("asks the model the profile names for the task, through the gateway", async () => {
    const binding = standInBinding([chatAnswer(GOOD)]);
    const ai = createAiRunner(binding, {});

    const answer = await ai.run(ASK);

    expect(answer.value).toEqual(GOOD);
    expect(answer).toMatchObject({
      task: "build",
      profile: "standard",
      requested: AI_PROFILES.standard?.models.build.id,
      model: "@cf/test/stand-in",
      usage: { inputTokens: 12, outputTokens: 7 },
      logId: "log-1",
      tries: 1,
    });
    const call = binding.calls[0];
    expect(call?.model).toBe(AI_PROFILES.standard?.models.build.id);
    expect(call?.options?.gateway).toMatchObject({
      id: "default",
      metadata: { app: "recipeflare", task: "build", profile: "standard" },
    });
  });

  it("sends the schema with the question, and the model's own extras", async () => {
    const binding = standInBinding([chatAnswer(GOOD)]);
    await createAiRunner(binding, { AI_PROFILE: "qwen" }).run(ASK);

    const inputs = binding.calls[0]?.inputs as {
      messages: { role: string; content: unknown }[];
      response_format: {
        type: string;
        json_schema: { name: string; schema: { required: string[] } };
      };
      reasoning_effort?: string;
      chat_template_kwargs?: { enable_thinking?: boolean };
    };
    expect(inputs.messages.map((message) => message.role)).toEqual(["system", "user"]);
    expect(inputs.messages[1]?.content).toBe(ASK.prompt);
    expect(inputs.response_format.type).toBe("json_schema");
    expect(inputs.response_format.json_schema.name).toBe("sum");
    expect(inputs.response_format.json_schema.schema.required).toEqual(["word", "sum"]);
    expect(inputs.reasoning_effort).toBe("low");
    // The model that writes a recipe up is told not to reason first, as the reader is.
    expect(inputs.chat_template_kwargs).toEqual({ enable_thinking: false });
  });

  it("knows what every model of every profile costs", () => {
    // A model added to a profile without its price from the pricing page fails here.
    for (const profile of Object.values(AI_PROFILES)) {
      for (const [task, model] of Object.entries(profile.models)) {
        // A speech model is priced by the audio minute; every other by the token.
        if (task === "listen") {
          expect(model.perMinute, `${profile.name}: ${task}`).toBeGreaterThan(0);
          continue;
        }
        expect(model.price?.input, `${profile.name}: ${task}`).toBeGreaterThan(0);
        expect(model.price?.output, `${profile.name}: ${task}`).toBeGreaterThan(0);
      }
    }
  });

  it("works out a call's cost from its tokens, and leaves out what it cannot", () => {
    const writer = "@cf/qwen/qwen3.8-27b";
    // 1,500 × 40,909 + 600 × 290,909 Neurons for a million tokens: about 61.4 and 174.5.
    expect(neuronsOf({ model: writer, inputTokens: 1500, outputTokens: 600 })).toBeCloseTo(
      235.9,
      1,
    );
    expect(neuronsOf({ model: writer, inputTokens: null, outputTokens: 600 })).toBeNull();
    // Named by the service without its provider, it is still the same model.
    expect(neuronsOf({ model: "qwen3.8-27b", inputTokens: 1500, outputTokens: 600 })).toBeCloseTo(
      235.9,
      1,
    );
    // A model no profile names, as the connection check may ask, has no price here.
    expect(neuronsOf({ model: "@cf/other/model", inputTokens: 10, outputTokens: 10 })).toBeNull();
    // A speech model is billed by the audio minute: 90 seconds at 46.63 Neurons a minute.
    const whisper = "@cf/openai/whisper-large-v3-turbo";
    expect(
      neuronsOf({ model: whisper, inputTokens: null, outputTokens: null, audioSeconds: 90 }),
    ).toBeCloseTo(69.9, 1);
    expect(neuronsOf({ model: whisper, inputTokens: null, outputTokens: null })).toBeNull();
    expect(
      costOf([
        { model: writer, inputTokens: 1500, outputTokens: 600 },
        { model: writer, inputTokens: 1500, outputTokens: 600 },
        { model: "@cf/other/model", inputTokens: 10, outputTokens: 10 },
      ]),
    ).toEqual({ neurons: 472, uncosted: 1 });
  });

  it("tells every model of every profile not to reason first", () => {
    // Left to reason, one card took minutes. A model added to a profile without the switch fails here.
    for (const profile of Object.values(AI_PROFILES)) {
      for (const [task, model] of Object.entries(profile.models)) {
        expect(toldNotToReason(model), `${profile.name}: ${task}`).toBe(true);
        // Its name is what the app shows in place of the ID.
        expect(model.name.trim(), `${profile.name}: ${task}`).not.toBe("");
        expect(model.name).not.toContain("/");
      }
    }
  });

  it("tells the model that reads photographs not to reason first", async () => {
    // Left to itself it reasons before answering, and a two-sided card ran past three minutes.
    const binding = standInBinding([chatAnswer(GOOD)]);
    await createAiRunner(binding, {}).run({ ...ASK, task: "read" });

    const inputs = binding.calls[0]?.inputs as {
      chat_template_kwargs?: { enable_thinking?: boolean };
    };
    expect(inputs.chat_template_kwargs).toEqual({ enable_thinking: false });
  });

  it("says how much of what a model wrote was reasoning, when the model says", async () => {
    const reasoned = chatAnswer(GOOD, {
      usage: {
        prompt_tokens: 20,
        completion_tokens: 90,
        completion_tokens_details: { reasoning_tokens: 75 },
      },
    });
    const told = await createAiRunner(standInBinding([reasoned]), {}).run(ASK);
    expect(told.usage).toEqual({ inputTokens: 20, outputTokens: 90, reasoningTokens: 75 });

    const untold = await createAiRunner(standInBinding([chatAnswer(GOOD)]), {}).run(ASK);
    expect(untold.usage).toEqual({ inputTokens: 12, outputTokens: 7, reasoningTokens: null });
  });

  it("goes through the gateway the setting names", async () => {
    const binding = standInBinding([chatAnswer(GOOD)]);
    await createAiRunner(binding, { AI_GATEWAY: "kitchen" }).run(ASK);

    expect(binding.calls[0]?.options?.gateway).toMatchObject({ id: "kitchen" });
  });

  it("asks the gateway not to keep what was asked and answered, unless told to", async () => {
    const quiet = standInBinding([chatAnswer(GOOD)]);
    await createAiRunner(quiet, {}).run(ASK);
    expect(quiet.calls[0]?.options?.extraHeaders).toEqual({
      "cf-aig-collect-log-payload": "false",
    });

    const kept = standInBinding([chatAnswer(GOOD)]);
    await createAiRunner(kept, { AI_LOG_CONTENT: "true" }).run(ASK);
    expect(kept.calls[0]?.options?.extraHeaders).toEqual({});
  });

  it("shows a model its pictures after the words, as data addresses", async () => {
    const binding = standInBinding([chatAnswer(GOOD)]);
    await createAiRunner(binding, {}).run({
      ...ASK,
      task: "read",
      images: [{ type: "image/png", bytes: new Uint8Array([1, 2, 3]) }],
    });

    const messages = binding.calls[0]?.inputs.messages as { content: unknown }[] | undefined;
    expect(messages?.[1]?.content).toEqual([
      { type: "text", text: ASK.prompt },
      { type: "image_url", image_url: { url: "data:image/png;base64,AQID" } },
    ]);
    expect(binding.calls[0]?.model).toBe(AI_PROFILES.standard?.models.read.id);
  });

  it("asks one model by name in place of the profile's", async () => {
    const binding = standInBinding([chatAnswer(GOOD)]);
    const answer = await createAiRunner(binding, {}).run({ ...ASK, model: "openai/some-model" });

    expect(binding.calls[0]?.model).toBe("openai/some-model");
    expect(answer.requested).toBe("openai/some-model");
  });

  it("reads the older answer shape too, as text or as an object", async () => {
    const asText = standInBinding([{ response: JSON.stringify(GOOD) }]);
    expect((await createAiRunner(asText, {}).run(ASK)).value).toEqual(GOOD);

    const asObject = standInBinding([{ response: GOOD, usage: null }]);
    const answer = await createAiRunner(asObject, {}).run(ASK);
    expect(answer.value).toEqual(GOOD);
    expect(answer.usage).toBeNull();
  });

  it("finds the JSON in an answer that wraps it", () => {
    expect(jsonIn('```json\n{"a": 1}\n```')).toEqual({ a: 1 });
    expect(jsonIn('Here you are: {"a": {"b": 2}} Enjoy.')).toEqual({ a: { b: 2 } });
    expect(() => jsonIn("ready, 5")).toThrow();
  });
});

describe("an answer that is not what was asked for", () => {
  it("is asked for once more", async () => {
    const binding = standInBinding([chatAnswer("ready, five"), chatAnswer(GOOD)]);
    const answer = await createAiRunner(binding, {}).run(ASK);

    expect(answer.value).toEqual(GOOD);
    expect(answer.tries).toBe(2);
    expect(binding.calls).toHaveLength(2);
  });

  it("fails clearly, and not as worth retrying, when it happens twice running", async () => {
    const binding = standInBinding([chatAnswer({ word: "ready" })]);
    const failure = await failureOf(createAiRunner(binding, {}).run(ASK));

    expect(failure.reason).toBe("bad_answer");
    expect(failure.retryable).toBe(false);
    expect(binding.calls).toHaveLength(2);
  });

  it("counts an answer cut short, and the service giving up on the schema", async () => {
    const cut = standInBinding([
      chatAnswer('{"word": "rea', {
        choices: [{ message: { content: '{"word": "rea' }, finish_reason: "length" }],
      }),
    ]);
    expect((await failureOf(createAiRunner(cut, {}).run(ASK))).reason).toBe("bad_answer");

    const gaveUp = standInBinding([upstream("JSON Mode couldn't be met"), chatAnswer(GOOD)]);
    const answer = await createAiRunner(gaveUp, {}).run(ASK);
    expect(answer.tries).toBe(2);
  });

  describe("an answer that ran to its limit", () => {
    /** An answer the service says it cut off, as far as it had got. */
    const cutOff = (content: string, tokens = 8000) =>
      chatAnswer(content, {
        choices: [{ message: { content }, finish_reason: "length" }],
        usage: { prompt_tokens: 900, completion_tokens: tokens },
      });

    it("is used when it is whole all the same", async () => {
      // Everything asked for, and then white space until the limit.
      const binding = standInBinding([cutOff(`${JSON.stringify(GOOD)}\n\n\n   `)]);

      const answer = await createAiRunner(binding, {}).run(ASK);

      expect(answer.value).toEqual(GOOD);
      expect(answer.tries).toBe(1);
      expect(answer.cutShort).toBeUndefined();
    });

    it("hands what it has to a caller that can use it, and does not ask again", async () => {
      const binding = standInBinding([cutOff('{"word": "ready", "sum": 5, "more": ["a", "b')]);
      const seen: string[] = [];

      const answer = await createAiRunner(binding, {}).run({
        ...ASK,
        salvage: (text) => {
          seen.push(text);
          return GOOD;
        },
      });

      expect(seen).toEqual(['{"word": "ready", "sum": 5, "more": ["a", "b']);
      expect(answer).toMatchObject({ value: GOOD, tries: 1, cutShort: true });
      // What it cost is known even so.
      expect(answer.usage).toMatchObject({ inputTokens: 900, outputTokens: 8000 });
      expect(binding.calls).toHaveLength(1);
    });

    it("checks what the caller made of it against the schema, like any answer", async () => {
      const binding = standInBinding([cutOff('{"word": "rea')]);

      const failure = await failureOf(
        createAiRunner(binding, {}).run({ ...ASK, salvage: () => ({ word: 7 }) }),
      );

      expect(failure.reason).toBe("bad_answer");
      // Not usable, so it was asked for again as before.
      expect(binding.calls).toHaveLength(2);
    });

    it("says where it stopped when it fails, in counts and our own field names only", async () => {
      const text = `{"word": "${"round and round ".repeat(40)}`;
      const binding = standInBinding([cutOff(text, 4096)]);

      const failure = await failureOf(createAiRunner(binding, {}).run(ASK));

      expect(failure.message).toBe("The model's answer was cut short.");
      expect(failure.detail).toBe(
        `${text.length} characters; stopped in "word"; its end repeats every 16 characters`,
      );
      expect(failure.detail).not.toContain("round");
      expect(failure.usage).toMatchObject({ outputTokens: 4096 });
    });
  });

  it("does not ask again when the model declined", async () => {
    const binding = standInBinding([
      { choices: [{ message: { content: null, refusal: "I cannot help with that." } }] },
    ]);
    const failure = await failureOf(createAiRunner(binding, {}).run(ASK));

    expect(failure.reason).toBe("refused");
    expect(failure.retryable).toBe(false);
    expect(binding.calls).toHaveLength(1);
  });
});

describe("a call that fails", () => {
  it("is not worth retrying for a retired model", async () => {
    const binding = standInBinding([
      upstream("5028: @cf/zai-org/glm-5.3-flash was deprecated on 2026-11-20."),
    ]);
    const failure = await failureOf(createAiRunner(binding, {}).run(ASK));

    expect(failure.reason).toBe("model");
    expect(failure.retryable).toBe(false);
    expect(binding.calls).toHaveLength(1);
  });

  it.each([
    ["5007: No such model @cf/nobody/nothing or task", "model", false],
    ["5035: This model requires a Workers Paid plan.", "model", false],
    ["3040: Capacity temporarily exceeded, please try again.", "unavailable", true],
    ["3007: Request timeout", "unavailable", true],
    ["3036: You have used up your daily free allocation of 10,000 neurons.", "limit", false],
    ["2052: Insufficient unified billing balance for this request.", "limit", false],
    ["3006: Request is too large", "request", false],
    ["AiGatewayError: 7003: User Input Error", "request", false],
    [
      "AiGatewayError: 2018: Unified billing rate limit exceeded for this gateway.",
      "unavailable",
      true,
    ],
  ])("reads the service's code in %j", (message, reason, retryable) => {
    const failure = classifyFailure(upstream(message));
    expect([failure.reason, failure.retryable]).toEqual([reason, retryable]);
  });

  it("falls back on the HTTP status for a code it does not know", () => {
    expect(classifyFailure(upstream("9999: something new"), 410).reason).toBe("model");
    expect(classifyFailure(upstream("something new"), 503).retryable).toBe(true);
    expect(classifyFailure(upstream("something new"), 402).reason).toBe("limit");
  });

  it("treats a spend limit as a limit, though it answers like a rate limit", () => {
    const failure = classifyFailure(upstream("Spend limit exceeded for this gateway"), 429);
    expect([failure.reason, failure.retryable]).toEqual(["limit", false]);
  });

  it("gives up on a model that takes too long, and says it may work later", async () => {
    const binding = standInBinding([]);
    binding.run = (_model, _inputs, options) =>
      new Promise((_resolve, reject) => {
        const signal = options?.signal as AbortSignal;
        signal.addEventListener("abort", () => reject(signal.reason));
      });
    const failure = await failureOf(createAiRunner(binding, {}, { timeoutMs: 5 }).run(ASK));

    expect(failure.reason).toBe("unavailable");
    expect(failure.retryable).toBe(true);
  });

  it("waits as long as a call says it needs, whatever the others get", async () => {
    const slow = (milliseconds: number) => {
      const binding = standInBinding([]);
      binding.run = (_model, _inputs, options) =>
        new Promise((resolve, reject) => {
          const signal = options?.signal as AbortSignal;
          signal.addEventListener("abort", () => reject(signal.reason));
          setTimeout(() => resolve(chatAnswer(GOOD)), milliseconds);
        });
      return binding;
    };

    // Reading photographs asks for longer than the rest, and gets it.
    const patient = createAiRunner(slow(40), {}, { timeoutMs: 5 });
    expect((await patient.run({ ...ASK, timeoutMs: 2000 })).value).toEqual(GOOD);
    // And a call can ask for less.
    const failure = await failureOf(createAiRunner(slow(2000), {}).run({ ...ASK, timeoutMs: 5 }));
    expect(failure.message).toBe("The model took too long to answer.");
  });

  it("counts an error nobody foresaw as worth another try", () => {
    const failure = classifyFailure(new Error("socket hang up"));
    expect([failure.reason, failure.retryable]).toEqual(["unavailable", true]);
  });

  it("fails on a profile setting that names none, before asking anything", async () => {
    const binding = standInBinding([chatAnswer(GOOD)]);
    const failure = await failureOf(createAiRunner(binding, { AI_PROFILE: "nope" }).run(ASK));

    expect(failure.reason).toBe("settings");
    expect(binding.calls).toHaveLength(0);
  });
});

describe("POST /api/v1/ai/check", () => {
  const OWNER = "ai-owner@example.com";
  const MEMBER = "ai-member@example.com";

  beforeAll(async () => {
    // The first person through the door is the owner.
    await signedIn(env, OWNER).get("/me");
    await signedIn(env, MEMBER).get("/me");
  });

  it("tells the owner which model answered", async () => {
    const binding = standInBinding([chatAnswer(GOOD)]);
    const api = signedIn(env, OWNER, { ai: createAiRunner(binding, {}) });

    const response = await api.post("/ai/check", {});

    expect(response.status).toBe(200);
    expect(AiCheckResponse.parse(await response.json())).toMatchObject({
      ok: true,
      profile: "standard",
      task: "build",
      requested: AI_PROFILES.standard?.models.build.id,
      model: "@cf/test/stand-in",
      tries: 1,
    });
  });

  it("checks the task and the model it is asked to", async () => {
    const binding = standInBinding([chatAnswer(GOOD)]);
    const api = signedIn(env, OWNER, { ai: createAiRunner(binding, {}) });

    const body = AiCheckResponse.parse(
      await (await api.post("/ai/check", { task: "read", model: "@cf/some/other" })).json(),
    );

    expect(body).toMatchObject({ ok: true, task: "read", requested: "@cf/some/other" });
    expect(binding.calls[0]?.model).toBe("@cf/some/other");
  });

  it("says why no model answered, and whether trying again would help", async () => {
    const binding = standInBinding([
      upstream("5028: @cf/zai-org/glm-5.3-flash was deprecated on 2026-11-20."),
    ]);
    const api = signedIn(env, OWNER, { ai: createAiRunner(binding, {}) });

    const response = await api.post("/ai/check", { model: "@cf/zai-org/glm-5.3-flash" });

    expect(response.status).toBe(200);
    expect(AiCheckResponse.parse(await response.json())).toMatchObject({
      ok: false,
      requested: "@cf/zai-org/glm-5.3-flash",
      reason: "model",
      retryable: false,
    });
  });

  it("reports a profile setting that names none", async () => {
    const binding = standInBinding([chatAnswer(GOOD)]);
    const api = signedIn(env, OWNER, { ai: createAiRunner(binding, { AI_PROFILE: "nope" }) });

    const body = AiCheckResponse.parse(await (await api.post("/ai/check", {})).json());

    expect(body).toMatchObject({ ok: false, reason: "settings" });
    expect(binding.calls).toHaveLength(0);
  });

  it("is for the owner only", async () => {
    const binding = standInBinding([chatAnswer(GOOD)]);
    const api = signedIn(env, MEMBER, { ai: createAiRunner(binding, {}) });

    const response = await api.post("/ai/check", {});

    expect(response.status).toBe(403);
    expect(ErrorBody.parse(await response.json()).error.code).toBe("forbidden");
    expect(binding.calls).toHaveLength(0);
  });

  it("refuses a task that is not one", async () => {
    const api = signedIn(env, OWNER, { ai: createAiRunner(standInBinding([]), {}) });

    expect((await api.post("/ai/check", { task: "sing" })).status).toBe(400);
  });
});

describe("saying where a cut-off answer stopped", () => {
  const FIELDS = ["readable", "sides", "unsure"];

  it("names the last of our fields it had begun", () => {
    const text = '{"readable": true, "sides": ["Shortbread, 1 cup';
    expect(describeCut(text, FIELDS)).toBe(`${text.length} characters; stopped in "sides"`);
  });

  it("does not take a word of the answer for a field", () => {
    // The card's own text has something that looks like a field in it.
    const text = '{"readable": true, "sides": ["Note \\"butter\\": soft"';
    expect(describeCut(text, FIELDS)).toContain('stopped in "sides"');
    expect(describeCut(text, FIELDS)).not.toContain("butter");
  });

  it("says when it ended in white space, or before anything", () => {
    const text = `{"readable": true,${" ".repeat(60)}`;
    expect(describeCut(text, FIELDS)).toBe(
      `${text.length} characters; stopped in "readable"; ends in 60 characters of white space`,
    );
    expect(describeCut("", FIELDS)).toBe("0 characters; stopped before any field");
  });
});

describe("transcribing", () => {
  const AUDIO = new TextEncoder().encode("ID3 not really audio");
  const heard = (text: string, duration = 61.5) => ({
    text: ` ${text} `,
    word_count: 3,
    transcription_info: { language: "en", duration, duration_after_vad: duration - 2 },
  });

  it("sends the audio to the speech model through the gateway, and says how long it was", async () => {
    const binding = standInBinding([heard("two eggs please")]);
    const runner = createAiRunner(binding, {});

    const answer = await runner.transcribe({
      audio: AUDIO,
      language: "en",
      promptVersion: "listen-1",
    });

    expect(answer).toMatchObject({
      value: { text: "two eggs please", language: "en" },
      task: "listen",
      model: "@cf/openai/whisper-large-v3-turbo",
      promptVersion: "listen-1",
      audioSeconds: 61.5,
      usage: null,
    });
    const [call] = binding.calls;
    expect(call?.model).toBe("@cf/openai/whisper-large-v3-turbo");
    expect(call?.inputs).toMatchObject({ task: "transcribe", vad_filter: true, language: "en" });
    expect(typeof call?.inputs.audio).toBe("string");
    // Nothing of what was heard is kept by the gateway unless the owner asked for it.
    expect(call?.options).toMatchObject({
      extraHeaders: { "cf-aig-collect-log-payload": "false" },
      gateway: { metadata: { task: "listen" } },
    });
  });

  it("is written to the AI log with the seconds it heard, which say what it cost", async () => {
    const binding = standInBinding([heard("two eggs please", 90)]);
    const runner = loggedRunner(createAiRunner(binding, {}), env.DB, { source: "import" });

    await runner.transcribe({ audio: AUDIO, promptVersion: "listen-1" });

    const log = await aiLog(env.DB, 1);
    const listened = log.sums.find((sum) => sum.job === "listen");
    expect(listened).toMatchObject({ model: "@cf/openai/whisper-large-v3-turbo", calls: 1 });
    // 90 seconds at 46.63 Neurons a minute.
    expect(listened?.neurons).toBe(70);
    expect(listened?.uncosted).toBe(0);
  });

  it("leaves the language to the model when the platform did not say", async () => {
    const binding = standInBinding([heard("deux oeufs")]);

    await createAiRunner(binding, {}).transcribe({ audio: AUDIO });

    expect(binding.calls[0]?.inputs).not.toHaveProperty("language");
  });

  it("tells the model a language as the bare code it takes, or not at all", async () => {
    // YouTube said "en-US" on 11 Dec 2026, and the model refused it (3030), failing the import.
    const binding = standInBinding([heard("two eggs"), heard("zwei Eier"), heard("two eggs")]);
    const runner = createAiRunner(binding, {});

    await runner.transcribe({ audio: AUDIO, language: "en-US" });
    await runner.transcribe({ audio: AUDIO, language: "DE_de" });
    await runner.transcribe({ audio: AUDIO, language: "xx-unknown" });

    expect(binding.calls.map((call) => call.inputs.language)).toEqual(["en", "de", undefined]);
    expect(speechLanguage("en-orig")).toBe("en");
    expect(speechLanguage("yue")).toBe("yue");
    expect(speechLanguage("")).toBeNull();
    expect(speechLanguage(null)).toBeNull();
  });

  it("fails when the answer is not what a speech model says", async () => {
    const binding = standInBinding([{ nothing: "here" }]);

    const failure = await createAiRunner(binding, {})
      .transcribe({ audio: AUDIO })
      .then(
        () => null,
        (error: unknown) => error,
      );

    expect(failure).toBeInstanceOf(AiFailure);
    expect(failure).toMatchObject({ reason: "bad_answer" });
  });
});
