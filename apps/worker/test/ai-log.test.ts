import { env } from "cloudflare:workers";
import { AiLogResponse, ImportJob } from "@recipeflare/schema";
import { fixtureMember } from "@recipeflare/schema/fixtures";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AiFailure } from "../src/ai/failure";
import { loggedRunner } from "../src/ai/log";
import { createAiRunner } from "../src/ai/runner";
import { aiLog, recordAiCall } from "../src/db/aiCalls";
import { IMPORT_HANDLERS } from "../src/imports/handlers";
import { type ImportTools, runImportJob } from "../src/imports/runner";
import { chatAnswer, seedLists, signedIn, standInBinding } from "./helpers";

/**
 * The log of AI calls: every call written down with what it was for and how
 * long it took, and read back added up. The model is a stand-in and the
 * recipes are invented.
 */

const db = env.DB;
const queue = { send: async () => {} } as unknown as Queue;

beforeAll(async () => {
  await seedLists(db);
});
beforeEach(async () => {
  await db.prepare("DELETE FROM ai_calls").run();
});

type Row = {
  source: string;
  task: string;
  prompt: string | null;
  profile: string;
  model: string;
  milliseconds: number;
  input_tokens: number | null;
  output_tokens: number | null;
  tries: number;
  outcome: string;
  detail: string | null;
  import_job_id: string | null;
};
const logged = async () =>
  (await db.prepare("SELECT * FROM ai_calls ORDER BY at, id").all<Row>()).results;

const TEXT = `Oat Biscuits

1 cup oats
2 tbsp honey

Melt the honey. Stir in the oats.`;
const built = {
  recipe: true,
  title: "Oat Biscuits",
  description: "",
  yield: null,
  prepTime: null,
  cookTime: null,
  totalTime: null,
  source: null,
  ingredients: [
    { section: null, line: "1 cup oats", doubt: null },
    { section: null, line: "2 tbsp honey", doubt: null },
  ],
  steps: [{ section: null, text: "Melt the honey. Stir in the oats.", doubt: null }],
  notes: [],
};
const toolsWith = (answers: unknown[]) => {
  const binding = standInBinding(answers);
  const tools: ImportTools = { fetch, env, ai: createAiRunner(binding, {}), send: async () => {} };
  return { binding, tools };
};
const ASK = {
  task: "build" as const,
  system: "Answer in JSON.",
  prompt: "A secret family recipe: three cups of moonlight.",
  promptVersion: "build-2",
  schema: z.object({ word: z.string() }),
  schemaName: "word",
};

describe("writing a call down", () => {
  it("keeps what it was for, who answered, how long it took and what it cost", async () => {
    const runner = loggedRunner(
      createAiRunner(standInBinding([chatAnswer({ word: "ready" })]), {}),
      db,
      { source: "editor" },
    );

    await runner.run(ASK);

    expect(await logged()).toMatchObject([
      {
        source: "editor",
        task: "build",
        prompt: "build-2",
        profile: "standard",
        model: "@cf/test/stand-in",
        input_tokens: 12,
        output_tokens: 7,
        tries: 1,
        outcome: "ok",
        detail: null,
        import_job_id: null,
      },
    ]);
  });

  it("keeps nothing of what was asked or answered", async () => {
    const runner = loggedRunner(
      createAiRunner(standInBinding([chatAnswer({ word: "moonlight" })]), {}),
      db,
      { source: "editor" },
    );

    await runner.run(ASK);

    const everything = JSON.stringify(await logged());
    expect(everything).not.toContain("moonlight");
    expect(everything).not.toContain("secret");
  });

  it("writes down a call that gave no answer, with why", async () => {
    const busy = new Error("3040: Capacity temporarily exceeded, please try again.");
    const runner = loggedRunner(createAiRunner(standInBinding([busy]), {}), db, {
      source: "check",
    });

    await expect(runner.run(ASK)).rejects.toBeInstanceOf(AiFailure);

    expect(await logged()).toMatchObject([
      { source: "check", outcome: "unavailable", tries: 0, model: expect.stringMatching(/^@cf\//) },
    ]);
    expect((await logged())[0]?.detail).toContain("Capacity temporarily exceeded");
  });

  it("says where a cut-off answer stopped, and counts one that was kept apart", async () => {
    const cutOff = (content: string) =>
      chatAnswer(content, {
        choices: [{ message: { content }, finish_reason: "length" }],
        usage: { prompt_tokens: 900, completion_tokens: 8000 },
      });
    const failing = loggedRunner(
      createAiRunner(standInBinding([cutOff('{"word": "rea')]), {}),
      db,
      { source: "editor" },
    );
    await expect(failing.run(ASK)).rejects.toBeInstanceOf(AiFailure);
    const kept = loggedRunner(createAiRunner(standInBinding([cutOff('{"word": "rea')]), {}), db, {
      source: "editor",
    });
    await kept.run({ ...ASK, salvage: () => ({ word: "ready" }) });

    const rows = await logged();
    expect(rows.map((row) => row.outcome).sort()).toEqual(["bad_answer", "cut_short"]);
    const failed = rows.find((row) => row.outcome === "bad_answer");
    expect(failed?.detail).toBe(
      'The model\'s answer was cut short. (13 characters; stopped in "word")',
    );
    expect(failed?.output_tokens).toBe(8000);
  });

  it("lets the call answer when the log itself cannot be written", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = {
      prepare: () => {
        throw new Error("the database is away");
      },
    } as unknown as D1Database;
    const runner = loggedRunner(
      createAiRunner(standInBinding([chatAnswer({ word: "ready" })]), {}),
      broken,
      { source: "editor" },
    );

    expect((await runner.run(ASK)).value).toEqual({ word: "ready" });
  });
});

describe("an import's calls", () => {
  it("are in the log under the import, each with the job it did", async () => {
    const api = signedIn({ ...env, IMPORT_QUEUE: queue }, fixtureMember.email ?? "");
    const response = await api.post("/imports", { kind: "text", text: TEXT });
    const job = ImportJob.parse(await response.json());

    await runImportJob(job.id, IMPORT_HANDLERS, toolsWith([chatAnswer(built)]).tools, null);

    const rows = await logged();
    // Written up, and beside that the household's organizers asked about.
    expect(rows.map((row) => row.prompt?.replace(/-\d+$/, "")).sort()).toEqual([
      "build",
      "organize",
    ]);
    expect(rows.every((row) => row.source === "import" && row.import_job_id === job.id)).toBe(true);
  });
});

describe("GET /api/v1/ai/log", () => {
  const api = signedIn(env, fixtureMember.email ?? "");
  const NOW = Date.parse("2026-12-01T12:00:00.000Z");
  const call = (changes: object = {}) => ({
    at: "2026-12-01T10:00:00.000Z",
    source: "import" as const,
    task: "read" as const,
    prompt: "read-2",
    profile: "standard",
    model: "@cf/test/reader",
    milliseconds: 6000,
    inputTokens: 1000,
    outputTokens: 200,
    audioSeconds: null,
    tries: 1,
    outcome: "ok",
    detail: null,
    importJobId: null,
    ...changes,
  });

  it("adds the calls up for each job and model: how many, the usual time, the slowest, what failed", async () => {
    for (const entry of [
      call({ milliseconds: 5000 }),
      call({ milliseconds: 7000 }),
      call({ milliseconds: 170000, outcome: "cut_short" }),
      call({ milliseconds: 180000, outcome: "unavailable", detail: "The model took too long." }),
      call({ task: "build", prompt: "build-2", model: "@cf/test/writer", milliseconds: 13000 }),
      // An older wording of the same job is the same job.
      call({ task: "build", prompt: "build-1", model: "@cf/test/writer", milliseconds: 50000 }),
    ]) {
      await recordAiCall(db, entry);
    }

    const log = await aiLog(db, 30, NOW);

    expect(log.calls).toBe(6);
    expect(log.sums).toEqual([
      {
        job: "read",
        model: "@cf/test/reader",
        calls: 4,
        failed: 1,
        cutShort: 1,
        // Of 5, 7, 170 and 180 seconds, half came in at 7 or under.
        medianMs: 7000,
        slowestMs: 180000,
        // A test model has no price, so none of these is counted.
        neurons: 0,
        uncosted: 4,
      },
      {
        job: "build",
        model: "@cf/test/writer",
        calls: 2,
        failed: 0,
        cutShort: 0,
        medianMs: 13000,
        slowestMs: 50000,
        neurons: 0,
        uncosted: 2,
      },
    ]);
    expect(log.slowest.map((entry) => entry.milliseconds).slice(0, 3)).toEqual([
      180000, 170000, 50000,
    ]);
    expect(log.failures).toMatchObject([
      { outcome: "unavailable", detail: "The model took too long." },
    ]);
  });

  it("says what the calls cost, from their tokens and their model's price", async () => {
    // A day of its own, so that nothing written by another test is added in.
    const at = "2027-03-01T10:00:00.000Z";
    const reader = "@cf/google/gemma-4-26b-a4b-it";
    for (const entry of [
      call({ at, model: reader, inputTokens: 2000, outputTokens: 300 }),
      call({ at, model: reader, inputTokens: 2000, outputTokens: 300 }),
      // Gave no answer and the service did not say what it read: its cost is not known.
      call({ at, model: reader, inputTokens: null, outputTokens: null, outcome: "unavailable" }),
    ]) {
      await recordAiCall(db, entry);
    }

    const log = await aiLog(db, 1, Date.parse("2027-03-01T12:00:00.000Z"));

    // Each answered call: 2,000 × 9,091 + 300 × 27,273 Neurons a million, about 26.4.
    expect(log.sums).toMatchObject([{ model: reader, calls: 3, neurons: 53, uncosted: 1 }]);
    expect(log).toMatchObject({ neurons: 53, uncosted: 1 });
  });

  it("leaves out calls from before the days asked for", async () => {
    await recordAiCall(db, call({ at: "2026-11-30T13:00:00.000Z" }));
    await recordAiCall(db, call({ at: "2026-10-01T10:00:00.000Z" }));

    expect((await aiLog(db, 1, NOW)).calls).toBe(1);
    expect((await aiLog(db, 90, NOW)).calls).toBe(2);
  });

  it("answers any member, with thirty days unless asked otherwise", async () => {
    await recordAiCall(db, call({ at: new Date().toISOString() }));

    const response = await api.get("/ai/log");

    expect(response.status).toBe(200);
    const log = AiLogResponse.parse(await response.json());
    expect(log.calls).toBe(1);
    expect(Date.now() - Date.parse(log.since)).toBeGreaterThan(29 * 24 * 60 * 60 * 1000);
    expect((await api.get("/ai/log?days=0")).status).toBe(400);
  });
});
