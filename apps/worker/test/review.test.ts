import { env } from "cloudflare:workers";
import {
  Asset,
  CompareResponse,
  draftToInput,
  ErrorBody,
  ImportJob,
  ImportListResponse,
  ImportReport,
  ImportReview,
  Recipe,
  type RecipeInput,
} from "@recipeflare/schema";
import {
  FIXTURE_TIME,
  fixtureFoods,
  fixtureMember,
  fixtureOrganizers,
  fixtureUnits,
} from "@recipeflare/schema/fixtures";
import { drizzle } from "drizzle-orm/d1";
import { beforeAll, describe, expect, it } from "vitest";
import { AI_PROFILES } from "../src/ai";
import { createAiRunner } from "../src/ai/runner";
import {
  createImportJob,
  failImportJob,
  loadImportJob,
  loadImportJobForRun,
} from "../src/db/importJobs";
import { importJobs, members } from "../src/db/schema";
import { IMPORT_HANDLERS } from "../src/imports/handlers";
import { type ImportMessage, type ImportTools, runImportJob } from "../src/imports/runner";
import { chatAnswer, seedLists, signedIn, standInBinding } from "./helpers";

/**
 * The record a save keeps of a review, and running a saved import again under
 * another profile. The model is a stand-in and the recipes are invented. What
 * real models make of real cards is the owner's comparison on staging.
 */

const db = env.DB;
const lists = { foods: fixtureFoods, units: fixtureUnits, organizers: fixtureOrganizers };

/** What the app put on the queue, to be run here by hand. */
const sent: ImportMessage[] = [];
const queue = {
  send: async (message: ImportMessage) => {
    sent.push(message);
  },
} as unknown as Queue;

const HELPER = "helper@example.com";
/** The household's owner, where comparing is switched on. */
const owner = signedIn(
  { ...env, IMPORT_QUEUE: queue, AI_COMPARE: "on" } as Cloudflare.Env,
  fixtureMember.email ?? "",
);
/** The owner again, where it is not. */
const elsewhere = signedIn({ ...env, IMPORT_QUEUE: queue }, fixtureMember.email ?? "");
/** A member who is not the owner, where it is. */
const helper = signedIn(
  { ...env, IMPORT_QUEUE: queue, AI_COMPARE: "on" } as Cloudflare.Env,
  HELPER,
);

beforeAll(async () => {
  await seedLists(db);
  await drizzle(db).insert(members).values({
    id: "0192f0c0-0000-7000-8000-00000000be11",
    email: HELPER,
    displayName: "Helper",
    role: "member",
    createdAt: FIXTURE_TIME,
    updatedAt: FIXTURE_TIME,
  });
});

const TEXT = `Oat Biscuits

1 cup oats
1/2 cup butter
2 tbsp honey

Melt the butter with the honey.
Stir in the oats. Bake until gold.`;

const built = (changes: object = {}) => ({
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
    { section: null, line: "1/2 cup butter", doubt: null },
    { section: null, line: "2 tbsp honey", doubt: null },
  ],
  steps: [
    { section: null, text: "Melt the butter with the honey.", doubt: null },
    { section: null, text: "Stir in the oats. Bake until gold.", doubt: null },
  ],
  notes: [],
  ...changes,
});

const toolsWith = (answers: unknown[]) => {
  const binding = standInBinding(answers);
  const tools: ImportTools = { fetch, env, ai: createAiRunner(binding, {}), send: async () => {} };
  return { binding, tools };
};

/** Pasted text, written up by the stand-in and waiting in review. */
async function inReview(answer: object = built(), extra: Record<string, unknown> = {}) {
  const response = await owner.post("/imports", { kind: "text", text: TEXT });
  const job = ImportJob.parse(await response.json());
  // Its own message is run here by hand; what is left in `sent` is a comparison's.
  sent.length = 0;
  await runImportJob(job.id, IMPORT_HANDLERS, toolsWith([chatAnswer(answer, extra)]).tools, null);
  const draft = (await loadImportJob(db, job.id))?.result?.draft;
  if (!draft) {
    throw new Error("the import has no draft");
  }
  return { id: job.id, input: draftToInput(draft, lists).input as RecipeInput };
}

/** Saves a reviewed import, with whatever the cook changed, under a title of its own. */
async function save(id: string, input: RecipeInput, title: string) {
  const response = await owner.post("/recipes", { ...input, title, importJobId: id });
  expect(response.status).toBe(201);
  return Recipe.parse(await response.json());
}

async function recordOf(id: string) {
  const row = await drizzle(db).select().from(importJobs).all();
  const review = row.find((job) => job.id === id)?.review ?? null;
  return review === null ? null : ImportReview.parse(JSON.parse(review));
}

const report = async (api = owner) =>
  ImportReport.parse(await (await api.get("/imports/report")).json());

/** Empties the table, so that each group of tests counts only its own imports. */
const startAgain = async () => {
  await db.prepare("DELETE FROM import_jobs").run();
  sent.length = 0;
};

describe("the record a save keeps", () => {
  it("counts nothing for a draft saved as it was read, and says which profile wrote it", async () => {
    const { id, input } = await inReview();

    // The title a cook sees is the draft's; the one saved here differs only to keep slugs apart.
    await save(id, input, "Oat Biscuits");

    expect(await recordOf(id)).toMatchObject({
      profile: "standard",
      titleChanged: false,
      ingredients: { same: 3, moved: 0, changed: 0, added: 0, removed: 0 },
      steps: { same: 2, moved: 0, changed: 0, added: 0, removed: 0 },
      amounts: { changed: 0, unflagged: 0 },
    });
  });

  it("counts what the cook changed before saving", async () => {
    const { id, input } = await inReview();
    const lines = input.ingredientSections[0]?.items ?? [];
    const steps = input.stepSections[0]?.steps ?? [];
    // By hand: the butter's amount put right, a line of salt added, the second step removed.
    const changed: RecipeInput = {
      ...input,
      ingredientSections: [
        {
          title: null,
          items: [
            ...lines.map((line) =>
              line.originalText === "1/2 cup butter"
                ? {
                    ...line,
                    originalText: "1/3 cup butter",
                    quantity: null,
                    unitId: null,
                    foodId: null,
                  }
                : line,
            ),
            {
              id: crypto.randomUUID(),
              originalText: "1 pinch salt",
              quantity: null,
              unitId: null,
              foodId: null,
              note: "",
            },
          ],
        },
      ],
      stepSections: [{ title: null, steps: steps.slice(0, 1) }],
    };

    await save(id, changed, "Oat Biscuits, Corrected");

    expect(await recordOf(id)).toMatchObject({
      titleChanged: true,
      ingredients: { same: 2, moved: 0, changed: 1, added: 1, removed: 0 },
      steps: { same: 1, moved: 0, changed: 0, added: 0, removed: 1 },
      // The draft gave no warning about the butter.
      amounts: { changed: 1, unflagged: 1 },
    });
  });

  it("keeps none for a recipe typed in by hand", async () => {
    const { input } = await inReview();

    const response = await owner.post("/recipes", { ...input, title: "Typed Oat Biscuits" });

    expect(response.status).toBe(201);
    expect((await report()).cards.some((card) => card.title === "Typed Oat Biscuits")).toBe(false);
  });
});

describe("GET /api/v1/imports/report", () => {
  it("lists each saved import with its record, newest first, and no import still open", async () => {
    await startAgain();
    const first = await inReview();
    await save(first.id, first.input, "Report Biscuits One");
    // Answered as the model that writes recipes up names itself, so that its price is known.
    const second = await inReview(built(), { model: "@cf/qwen/qwen3.8-27b" });
    const recipe = await save(second.id, second.input, "Report Biscuits Two");
    await inReview();

    const { cards, compareWith } = await report();

    expect(cards.map((card) => card.title)).toEqual(["Report Biscuits Two", "Report Biscuits One"]);
    expect(cards[0]).toMatchObject({
      id: second.id,
      kind: "text",
      slug: recipe.slug,
      status: "completed",
      profile: "standard",
      review: { titleChanged: true, ingredients: { same: 3 } },
      comparisons: [],
    });
    // The stand-in answers at once; the time is there and is a whole number.
    expect(Number.isInteger(cards[0]?.milliseconds)).toBe(true);
    // What its calls cost, from the tokens each read and wrote: 12 read and 7 written by the
    // writer, about 2.5 Neurons. The question about organizers was answered by the stand-in
    // under its own name, which has no price, so it is said not to be counted.
    expect(cards[0]).toMatchObject({ neurons: 3, uncosted: 1 });
    expect(compareWith).toEqual(Object.keys(AI_PROFILES));
  });

  it("says how long a video's fetcher was up for it, and the most that cost", async () => {
    await startAgain();
    const { id, input } = await inReview();
    await save(id, input, "Report Fetched Biscuits");
    // As the runner keeps them: a probe that started the Container, a download a minute later.
    const fetches = [
      {
        what: "probe",
        milliseconds: 9_000,
        startedIn: 6_000,
        reached: true,
        at: "2026-12-03T10:00:09.000Z",
      },
      {
        what: "download",
        milliseconds: 21_000,
        startedIn: null,
        reached: true,
        at: "2026-12-03T10:01:30.000Z",
      },
    ];
    await db
      .prepare("UPDATE import_jobs SET work = json_set(work, '$.fetches', json(?1)) WHERE id = ?2")
      .bind(JSON.stringify(fetches), id)
      .run();

    const [card] = (await report()).cards;

    // 9 s at work, 60 s up until the download was asked, 21 s at work, then 2 minutes to sleep.
    expect(card?.containerMs).toBe(210_000);
    expect(card?.containerDollars).toBeGreaterThan(0);
  });

  it("says of each video its platform and what it was read from, and lists those not saved", async () => {
    await startAgain();
    const { id, input } = await inReview();
    await save(id, input, "Report Said Biscuits");
    // Made a video by hand, as one written up from its post, what was said and the screen.
    await db
      .prepare(
        "UPDATE import_jobs SET kind = 'video', input = ?1, result = json_set(result, '$.sourceText', ?2) WHERE id = ?3",
      )
      .bind(
        JSON.stringify({ url: "https://www.tiktok.com/@a_cook/video/7400000000000000001" }),
        "Post text:\nBiscuits!\n\nSaid in the video:\nYou need oats.\n\nWords on screen:\nOat biscuits",
        id,
      )
      .run();
    // Two not saved: a YouTube video that failed, and a Reel kept as a bookmark, waiting in review.
    const posted = async (url: string) =>
      ImportJob.parse(await (await owner.post("/imports", { kind: "url", url })).json());
    const failed = await posted("https://www.youtube.com/watch?v=abcdefghijk");
    const waiting = await posted("https://www.instagram.com/reel/AbCdEfGhIjK/");
    await db
      .prepare(
        "UPDATE import_jobs SET status = 'failed', error_code = 'retries_exhausted', error_message = 'The site could not be reached.', updated_at = '2026-12-04T10:00:00.000Z' WHERE id = ?1",
      )
      .bind(failed.id)
      .run();
    await db
      .prepare(
        `UPDATE import_jobs SET status = 'needs_review',
         result = json_object('readBy', 'link', 'note', 'The post is private. It is kept as a link.'),
         updated_at = '2026-12-04T11:00:00.000Z' WHERE id = ?1`,
      )
      .bind(waiting.id)
      .run();

    const { cards, unsavedVideos } = await report();

    // The platform from the link, when the input does not name it.
    expect(cards[0]?.video).toEqual({
      platform: "tiktok",
      from: ["post", "heard", "screen"],
      bookmark: false,
      why: null,
    });
    expect(unsavedVideos).toEqual([
      {
        id: waiting.id,
        platform: "instagram",
        status: "needs_review",
        video: { platform: "instagram", from: [], bookmark: true, why: "The post is private." },
        error: null,
        at: "2026-12-04T11:00:00.000Z",
      },
      {
        id: failed.id,
        platform: "youtube",
        status: "failed",
        video: null,
        error: { code: "retries_exhausted", message: "The site could not be reached." },
        at: "2026-12-04T10:00:00.000Z",
      },
    ]);
    // No link is in it, nor anything else of the post.
    expect(JSON.stringify(unsavedVideos)).not.toMatch(/https?:/);
    // A card that is not a video says nothing of one.
    await startAgain();
    const text = await inReview();
    await save(text.id, text.input, "Report Plain Biscuits");
    expect((await report()).cards[0]?.video).toBeUndefined();
  });

  it("says why a saved bookmark is one, and gives no link its title holds", async () => {
    await startAgain();
    const { id, input } = await inReview();
    // A Facebook post's title is its text, which can name the recipe's site.
    await save(id, input, "Creamy chicken. Recipe at: https://example.com/creamy-chi");
    await db
      .prepare(
        `UPDATE import_jobs SET kind = 'video', input = ?1,
         result = json_set(result, '$.readBy', 'link', '$.note', ?2) WHERE id = ?3`,
      )
      .bind(
        JSON.stringify({ url: "https://www.facebook.com/reel/1234567890123456" }),
        "No recipe could be read from the post's text, which is beside it. It is kept as a link.",
        id,
      )
      .run();

    const [card] = (await report()).cards;

    expect(card?.title).toBe("Creamy chicken. Recipe at: [link]");
    // What it was read from: here the text, which reads back as a post's.
    expect(card?.video).toEqual({
      platform: "facebook",
      from: ["post"],
      bookmark: true,
      why: "No recipe could be read from the post's text, which is beside it.",
    });
  });

  it("offers nothing to compare with where it is not switched on, or to a member who is not the owner", async () => {
    expect((await report(elsewhere)).compareWith).toEqual([]);
    expect((await report(helper)).compareWith).toEqual([]);
    // The record itself is the household's, and both can read it.
    expect((await report(helper)).cards.length).toBeGreaterThan(0);
  });
});

describe("POST /api/v1/imports/compare", () => {
  it("is refused where comparing is not switched on", async () => {
    const response = await elsewhere.post("/imports/compare", { profile: "gemma" });

    expect(response.status).toBe(403);
    expect(ErrorBody.parse(await response.json()).error.code).toBe("compare_off");
  });

  it("is refused to a member who is not the owner", async () => {
    const response = await helper.post("/imports/compare", { profile: "gemma" });

    expect(response.status).toBe(403);
    expect(ErrorBody.parse(await response.json()).error.code).toBe("owner_only");
  });

  it("is refused for a profile that does not exist", async () => {
    const response = await owner.post("/imports/compare", { profile: "the-best-one" });

    expect(response.status).toBe(400);
    expect(sent).toEqual([]);
  });

  it("runs a saved import again under the profile, and measures its draft against the saved recipe", async () => {
    await startAgain();
    const { id, input } = await inReview();
    await save(id, input, "Compared Oat Biscuits");
    // An import still in review is not compared: nobody has said what is right.
    await inReview();

    const response = await owner.post("/imports/compare", { profile: "gemma" });

    expect(response.status).toBe(202);
    expect(CompareResponse.parse(await response.json())).toEqual({ started: 1, waiting: 0 });
    expect(sent).toHaveLength(1);
    const comparison = sent[0]?.jobId ?? "";

    // This model reads the honey wrongly and misses the last step.
    const { binding, tools } = toolsWith([
      chatAnswer(
        built({
          ingredients: [
            { section: null, line: "1 cup oats", doubt: null },
            { section: null, line: "1/2 cup butter", doubt: null },
            { section: null, line: "2 tbsp money", doubt: null },
          ],
          steps: [{ section: null, text: "Melt the butter with the honey.", doubt: null }],
        }),
      ),
    ]);
    expect(await runImportJob(comparison, IMPORT_HANDLERS, tools, null)).toEqual({ ack: true });

    // It was asked of the profile's own model, and the call says so.
    expect(binding.calls[0]?.model).toBe(AI_PROFILES.gemma?.models.build.id);
    const calls = (await loadImportJobForRun(db, comparison))?.work.calls ?? [];
    expect(calls.every((call) => call.profile === "gemma")).toBe(true);

    expect(await loadImportJob(db, comparison)).toMatchObject({
      status: "compared",
      recipeId: null,
    });
    expect(await recordOf(comparison)).toMatchObject({
      profile: "gemma",
      // Measured against the recipe as saved, whose title the cook had changed.
      titleChanged: true,
      ingredients: { same: 2, moved: 0, changed: 1, added: 0, removed: 0 },
      steps: { same: 1, moved: 0, changed: 0, added: 1, removed: 0 },
    });

    const { cards } = await report();
    expect(cards).toHaveLength(1);
    expect(cards[0]?.comparisons).toMatchObject([
      { id: comparison, profile: "gemma", status: "compared", review: { profile: "gemma" } },
    ]);
  });

  it("never shows a comparison among the imports waiting for a person", async () => {
    await startAgain();
    const { id, input } = await inReview();
    await save(id, input, "Unlisted Oat Biscuits");
    await owner.post("/imports/compare", { profile: "qwen" });

    const open = ImportListResponse.parse(await (await owner.get("/imports")).json());

    expect(open.items).toEqual([]);
    // Nor once it has failed, when an import of the cook's own would be listed.
    await db.prepare("UPDATE import_jobs SET status = 'failed' WHERE status = 'queued'").run();
    expect(ImportListResponse.parse(await (await owner.get("/imports")).json()).items).toEqual([]);
  });

  it("starts each card once for a profile, and puts a failed run back in line", async () => {
    await startAgain();
    const { id, input } = await inReview();
    await save(id, input, "Once Oat Biscuits");

    await owner.post("/imports/compare", { profile: "qwen" });
    const again = await owner.post("/imports/compare", { profile: "qwen" });

    expect(CompareResponse.parse(await again.json())).toEqual({ started: 0, waiting: 0 });
    expect(sent).toHaveLength(1);

    // Another profile is another run of the same card.
    await owner.post("/imports/compare", { profile: "standard" });
    expect(sent).toHaveLength(2);

    await db
      .prepare(
        "UPDATE import_jobs SET status = 'failed', error_code = 'ai_unavailable' WHERE id = ?1",
      )
      .bind(sent[0]?.jobId ?? "")
      .run();
    const retried = await owner.post("/imports/compare", { profile: "qwen" });

    expect(CompareResponse.parse(await retried.json())).toEqual({ started: 1, waiting: 0 });
    expect(sent[2]?.jobId).toBe(sent[0]?.jobId);
    expect((await loadImportJob(db, sent[0]?.jobId ?? ""))?.status).toBe("queued");
  });

  it("fails a comparison whose recipe has been deleted, and leaves it out of the cook's list", async () => {
    await startAgain();
    const { id, input } = await inReview();
    const recipe = await save(id, input, "Deleted Oat Biscuits");
    await owner.post("/imports/compare", { profile: "gemma" });
    await owner.delete(`/recipes/${recipe.id}`);

    await runImportJob(
      sent[0]?.jobId ?? "",
      IMPORT_HANDLERS,
      toolsWith([chatAnswer(built())]).tools,
      null,
    );

    expect(await loadImportJob(db, sent[0]?.jobId ?? "")).toMatchObject({
      status: "failed",
      error: { code: "nothing_to_compare" },
    });
  });
});

describe("POST /api/v1/imports/{id}/by-hand", () => {
  /** Pasted text the stand-in makes no recipe of: a failed import. */
  async function failedText() {
    const response = await owner.post("/imports", { kind: "text", text: TEXT });
    const job = ImportJob.parse(await response.json());
    sent.length = 0;
    await runImportJob(
      job.id,
      IMPORT_HANDLERS,
      toolsWith([chatAnswer(built({ recipe: false }))]).tools,
      null,
    );
    expect((await loadImportJob(db, job.id))?.status).toBe("failed");
    return job.id;
  }

  it("hands a failed import to review with nothing read, beside what was sent", async () => {
    await startAgain();
    const id = await failedText();

    const response = await owner.post(`/imports/${id}/by-hand`, {});

    expect(response.status).toBe(200);
    const job = ImportJob.parse(await response.json());
    expect(job).toMatchObject({ status: "needs_review", error: null });
    expect(job.result).toMatchObject({ readBy: "hand", sourceText: TEXT, issues: [] });
    // An empty draft: no title, no lines, no steps.
    expect(job.result?.draft).toMatchObject({
      title: "",
      ingredientSections: [],
      stepSections: [],
    });
    // No model is asked again, and nothing is queued.
    expect(sent).toEqual([]);
    // It is on the cook's list, waiting.
    const open = ImportListResponse.parse(await (await owner.get("/imports")).json());
    expect(open.items.map((item) => item.id)).toEqual([id]);
  });

  it("is refused for an import that has not failed, for a link, and for one that is not there", async () => {
    await startAgain();
    const waiting = await inReview();
    const link = await createImportJob(
      db,
      { kind: "url", sourceUrl: "https://kitchen.example.com/stew", input: {} },
      fixtureMember.id,
    );
    await failImportJob(db, link.id, { code: "no_recipe", message: "No recipe there." });

    expect((await owner.post(`/imports/${waiting.id}/by-hand`, {})).status).toBe(404);
    // A link has nothing of its own to type from.
    expect((await owner.post(`/imports/${link.id}/by-hand`, {})).status).toBe(404);
    expect((await owner.post(`/imports/${crypto.randomUUID()}/by-hand`, {})).status).toBe(404);
    expect((await loadImportJob(db, link.id))?.status).toBe("failed");
  });

  it("keeps no record of a review, and the report says it was typed in by hand", async () => {
    await startAgain();
    const id = await failedText();
    await owner.post(`/imports/${id}/by-hand`, {});

    const response = await owner.post("/recipes", {
      title: "Hand Typed Biscuits",
      ingredientSections: [
        { title: null, items: [{ id: crypto.randomUUID(), originalText: "1 cup oats" }] },
      ],
      importJobId: id,
    });

    expect(response.status).toBe(201);
    expect(await loadImportJob(db, id)).toMatchObject({ status: "completed" });
    // There was no draft for the saved recipe to be far from.
    expect(await recordOf(id)).toBeNull();
    const { cards } = await report();
    expect(cards).toMatchObject([
      { id, title: "Hand Typed Biscuits", byHand: true, review: null, comparisons: [] },
    ]);
  });

  it("can still be run again under another profile, which may read what this one could not", async () => {
    await startAgain();
    const id = await failedText();
    await owner.post(`/imports/${id}/by-hand`, {});
    await owner.post("/recipes", {
      title: "Reread Biscuits",
      ingredientSections: [
        { title: null, items: [{ id: crypto.randomUUID(), originalText: "1 cup oats" }] },
      ],
      importJobId: id,
    });

    const response = await owner.post("/imports/compare", { profile: "gemma" });

    expect(CompareResponse.parse(await response.json())).toEqual({ started: 1, waiting: 0 });
    await runImportJob(
      sent[0]?.jobId ?? "",
      IMPORT_HANDLERS,
      toolsWith([chatAnswer(built())]).tools,
      null,
    );
    // Measured against what the cook typed: one line the same, two the cook did not type.
    expect(await recordOf(sent[0]?.jobId ?? "")).toMatchObject({
      profile: "gemma",
      ingredients: { same: 1, removed: 2 },
    });
  });
});

describe("comparing a photographed card", () => {
  /** A real picture, one pixel square, with a byte after its end to tell two apart. */
  const png = (mark: number) =>
    Uint8Array.from([
      ...Uint8Array.from(
        atob(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
        ),
        (character) => character.charCodeAt(0),
      ),
      mark,
    ]);
  const reading = { readable: true, sides: [TEXT], unsure: [] };

  it("shows the other profile the photos the card was read from, which the recipe now has", async () => {
    await startAgain();
    const photos: string[] = [];
    for (const mark of [41, 42]) {
      const uploaded = await owner.upload("/assets?role=original", png(mark), "image/png");
      photos.push(Asset.parse(await uploaded.json()).id);
    }
    const created = await owner.post("/imports", { kind: "photo", photos, card: 3 });
    const job = ImportJob.parse(await created.json());
    const first = toolsWith([chatAnswer(reading), chatAnswer(built())]);
    await runImportJob(job.id, IMPORT_HANDLERS, first.tools, null);
    await runImportJob(job.id, IMPORT_HANDLERS, first.tools, "build");
    const draft = (await loadImportJob(db, job.id))?.result?.draft;
    if (!draft) {
      throw new Error("the card has no draft");
    }
    const response = await owner.post("/recipes", {
      ...draftToInput(draft, lists).input,
      title: "Card Oat Biscuits",
      importJobId: job.id,
      assets: photos.map((id) => ({ id, role: "original" })),
    });
    expect(response.status).toBe(201);
    sent.length = 0;

    await owner.post("/imports/compare", { profile: "qwen" });
    const comparison = sent[0]?.jobId ?? "";
    const second = toolsWith([chatAnswer(reading), chatAnswer(built())]);
    await runImportJob(comparison, IMPORT_HANDLERS, second.tools, null);
    await runImportJob(comparison, IMPORT_HANDLERS, second.tools, "build");

    // The reader was the profile's, and it was shown both sides of the card.
    expect(second.binding.calls[0]?.model).toBe(AI_PROFILES.qwen?.models.read.id);
    const messages = (second.binding.calls[0]?.inputs.messages ?? []) as { content: unknown }[];
    const shown = messages[1]?.content;
    expect((shown as { type: string }[]).filter((part) => part.type === "image_url")).toHaveLength(
      2,
    );
    expect(await recordOf(comparison)).toMatchObject({
      profile: "qwen",
      ingredients: { same: 3, changed: 0 },
      steps: { same: 2, changed: 0 },
    });
    // The photos are still the recipe's, and the card keeps its number in the report.
    const { cards } = await report();
    expect(cards[0]).toMatchObject({
      kind: "photo",
      card: 3,
      comparisons: [{ status: "compared" }],
    });
    expect(
      Recipe.parse(await (await owner.get("/recipes/card-oat-biscuits")).json()).assets,
    ).toHaveLength(2);
  });
});
