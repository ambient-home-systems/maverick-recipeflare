import type { ImportReport, ImportRun } from "../api";
import { checkDraft, RecipeDraft } from "../draft";
import type { ImportJob } from "../import-job";
import { videoSource } from "../post-text";
import type { ImportReview, ReviewCount } from "../review";
import { fixtureId, IMPORT_JOB_GROUP } from "./lists";

/**
 * Three imports from a link, one in each state the list has to show. The
 * addresses are on example.com and the draft is invented.
 */

const base = {
  kind: "url",
  result: null,
  error: null,
  recipeId: null,
  finishedAt: null,
} as const;

const cornbreadDraft = RecipeDraft.parse({
  title: "Skillet Cornbread",
  servings: 8,
  totalTimeSeconds: 35 * 60,
  sourceName: "Example Kitchen",
  sourceUrl: "https://recipes.example.com/skillet-cornbread",
  imageUrl: "https://recipes.example.com/images/skillet-cornbread.jpg",
  // Dinner and Weeknight are the household's own; the other two are not, and are only offered.
  suggestedCategories: ["Dinner", "Bread"],
  suggestedTags: ["Weeknight", "Comfort food"],
  ingredientSections: [
    {
      items: [
        { originalText: "1 cup cornmeal", quantity: 1, unitName: "cup", foodName: "cornmeal" },
        { originalText: "1 cup flour", quantity: 1, unitName: "cup", foodName: "flour" },
        { originalText: "1 cup buttermilk", quantity: 1, unitName: "cup", foodName: "buttermilk" },
        { originalText: "a knob of butter for the pan" },
      ],
    },
  ],
});

/** Still being read. */
export const importRunning: ImportJob = {
  ...base,
  id: fixtureId(IMPORT_JOB_GROUP, 1),
  status: "running",
  stage: "fetch",
  sourceUrl: "https://baking.example.com/recipes/overnight-oat-bread",
  attempts: 1,
  createdAt: "2026-11-22T09:20:00.000Z",
  updatedAt: "2026-11-22T09:20:05.000Z",
};

/** Read, and waiting for a person. The page had no steps, which review will flag. */
export const importNeedsReview: ImportJob = {
  ...base,
  id: fixtureId(IMPORT_JOB_GROUP, 2),
  status: "needs_review",
  stage: null,
  sourceUrl: "https://recipes.example.com/skillet-cornbread",
  result: {
    draft: cornbreadDraft,
    issues: checkDraft(cornbreadDraft),
    sourceText: null,
    readBy: "structured-data",
    namedSites: [],
    note: null,
  },
  attempts: 1,
  createdAt: "2026-11-22T09:12:00.000Z",
  updatedAt: "2026-11-22T09:12:20.000Z",
  finishedAt: "2026-11-22T09:12:20.000Z",
};

/** Refused by the site. It can be tried again from its row. */
export const importFailed: ImportJob = {
  ...base,
  id: fixtureId(IMPORT_JOB_GROUP, 3),
  status: "failed",
  stage: null,
  sourceUrl: "https://dinner.example.com/weeknight/sheet-pan-sausages",
  error: { code: "blocked", message: "The site does not let apps read its pages." },
  attempts: 3,
  createdAt: "2026-11-22T08:55:00.000Z",
  updatedAt: "2026-11-22T08:56:30.000Z",
  finishedAt: "2026-11-22T08:56:30.000Z",
};

/** Text as a cook might paste it from a message: invented, with a smudge and a missing time. */
export const pastedLemonBars = `Lemon Bars (from the church cookbook)

Makes 16

For the base:
1 cup flour
1/2 cup butter, cold
1/4 cup powdered sugar

For the top:
2 eggs
1 cup sugar
3 tbsp lemon juice
2 tbsp flour
1/2 tsp baking powdr
Zest of 1 lemon

Rub the butter into the flour and powdered sugar and press into an 8 inch pan.
Bake at 350 until pale gold, about 15 minutes.
Beat the eggs with everything else for the top and pour over the hot base.
Bake again until set. Cool before cutting.`;

const lemonBarsDraft = RecipeDraft.parse({
  title: "Lemon Bars",
  yieldQuantity: 16,
  sourceName: "the church cookbook",
  ingredientSections: [
    {
      title: "For the base",
      items: [
        { originalText: "1 cup flour" },
        { originalText: "1/2 cup butter, cold" },
        { originalText: "1/4 cup powdered sugar" },
      ],
    },
    {
      title: "For the top",
      items: [
        { originalText: "2 eggs" },
        { originalText: "1 cup sugar" },
        { originalText: "3 tbsp lemon juice" },
        { originalText: "2 tbsp flour" },
        { originalText: "1/2 tsp baking powder" },
        // The rules cannot read this one; a model did, and each part is in the line.
        { originalText: "Zest of 1 lemon", quantity: 1, foodName: "lemon", note: "Zest of" },
      ],
    },
  ],
  stepSections: [
    {
      steps: [
        {
          text: "Rub the butter into the flour and powdered sugar and press into an 8 inch pan.",
        },
        { text: "Bake at 350 until pale gold, about 15 minutes." },
        { text: "Beat the eggs with everything else for the top and pour over the hot base." },
        { text: "Bake again until set. Cool before cutting." },
      ],
    },
  ],
  // A model's guesses among the household's own. Review offers them; none is chosen.
  suggestedCategories: ["Dessert"],
  suggestedTags: ["Family favorite", "Holiday"],
  doubts: [
    {
      where: "ingredient:7",
      why: 'Has a word that is not in the text: "powder".',
    },
    { where: "step:3", why: "The text does not say how long to bake the second time." },
  ],
});

/** Made by a model from pasted text, and waiting for a person. Two things are in doubt. */
export const importPastedText: ImportJob = {
  ...base,
  kind: "text",
  id: fixtureId(IMPORT_JOB_GROUP, 4),
  status: "needs_review",
  stage: null,
  sourceUrl: null,
  result: {
    draft: lemonBarsDraft,
    issues: checkDraft(lemonBarsDraft),
    sourceText: pastedLemonBars,
    readBy: "ai",
    namedSites: [],
    note: null,
  },
  attempts: 1,
  createdAt: "2026-11-23T10:02:00.000Z",
  updatedAt: "2026-11-23T10:02:40.000Z",
  finishedAt: "2026-11-23T10:02:40.000Z",
};

/** Text in another language, as a cook might paste it from a relative's message. Invented. */
export const pastedKartoffelsuppe = `Kartoffelsuppe

500 g Kartoffeln, geschält
1 Zwiebel, fein gehackt
1,5 l Gemüsebrühe

Die Zwiebel in Butter anschwitzen. Kartoffeln und Brühe dazugeben und 20 Minuten kochen lassen.
Mit Salz und Pfeffer abschmecken.`;

const kartoffelsuppeDraft = RecipeDraft.parse({
  title: "Kartoffelsuppe",
  ingredientSections: [
    {
      title: null,
      items: [
        { originalText: "500 g Kartoffeln, geschält" },
        { originalText: "1 Zwiebel, fein gehackt" },
        { originalText: "1,5 l Gemüsebrühe" },
      ],
    },
  ],
  stepSections: [
    {
      steps: [
        {
          text: "Die Zwiebel in Butter anschwitzen. Kartoffeln und Brühe dazugeben und 20 Minuten kochen lassen.",
        },
        { text: "Mit Salz und Pfeffer abschmecken." },
      ],
    },
  ],
});

/** Written up by a model from text that is not in English. Review offers to translate it. */
export const importForeign: ImportJob = {
  ...base,
  kind: "text",
  id: fixtureId(IMPORT_JOB_GROUP, 9),
  status: "needs_review",
  stage: null,
  sourceUrl: null,
  result: {
    draft: kartoffelsuppeDraft,
    issues: checkDraft(kartoffelsuppeDraft),
    sourceText: pastedKartoffelsuppe,
    readBy: "ai",
    namedSites: [],
    note: null,
  },
  attempts: 1,
  createdAt: "2026-11-23T10:05:00.000Z",
  updatedAt: "2026-11-23T10:05:20.000Z",
  finishedAt: "2026-11-23T10:05:20.000Z",
};

const cardBase = { ...base, kind: "photo", sourceUrl: null } as const;

/**
 * A sitting of four cards on its way in: one being read, one being written
 * up, one ready, and one whose photo could not be read. Newest first, each
 * with its place in the sitting.
 */
export const fixtureCardImports: ImportJob[] = [
  {
    ...cardBase,
    id: fixtureId(IMPORT_JOB_GROUP, 5),
    card: 4,
    status: "running",
    stage: "read",
    attempts: 1,
    createdAt: "2026-11-23T10:30:40.000Z",
    updatedAt: "2026-11-23T10:30:45.000Z",
  },
  {
    ...cardBase,
    id: fixtureId(IMPORT_JOB_GROUP, 6),
    card: 3,
    status: "running",
    stage: "build",
    attempts: 0,
    createdAt: "2026-11-23T10:30:30.000Z",
    updatedAt: "2026-11-23T10:30:50.000Z",
  },
  {
    ...cardBase,
    id: fixtureId(IMPORT_JOB_GROUP, 7),
    card: 2,
    status: "needs_review",
    stage: "build",
    result: {
      draft: lemonBarsDraft,
      issues: checkDraft(lemonBarsDraft),
      sourceText: pastedLemonBars,
      readBy: "ai",
      namedSites: [],
      note: null,
    },
    attempts: 1,
    createdAt: "2026-11-23T10:30:20.000Z",
    updatedAt: "2026-11-23T10:31:10.000Z",
    finishedAt: "2026-11-23T10:31:10.000Z",
  },
  {
    ...cardBase,
    id: fixtureId(IMPORT_JOB_GROUP, 8),
    card: 1,
    status: "failed",
    stage: "read",
    error: { code: "unreadable", message: "Nothing could be read from the photo." },
    attempts: 1,
    createdAt: "2026-11-23T10:30:10.000Z",
    updatedAt: "2026-11-23T10:30:35.000Z",
    finishedAt: "2026-11-23T10:30:35.000Z",
  },
];

/** Newest first, as the list shows them. */
export const fixtureImportJobs: ImportJob[] = [importRunning, importNeedsReview, importFailed];

const untouched = (same: number): ReviewCount => ({
  same,
  moved: 0,
  changed: 0,
  added: 0,
  removed: 0,
});

const review = (profile: string | null, changes: Partial<ImportReview> = {}): ImportReview => ({
  profile,
  titleChanged: false,
  ingredients: untouched(8),
  steps: untouched(5),
  amounts: { changed: 0, unflagged: 0 },
  at: "2026-11-24T09:00:00.000Z",
  ...changes,
});

const compared = (number: number, profile: string, run: Partial<ImportRun> = {}): ImportRun => ({
  id: fixtureId(IMPORT_JOB_GROUP, number),
  profile,
  status: "compared",
  review: review(profile),
  error: null,
  milliseconds: 21_000,
  neurons: 85,
  uncosted: 0,
  containerMs: 0,
  containerDollars: 0,
  ...run,
});

/**
 * The import report, with one import in each state the page has to show: a
 * video and its fetcher's time, an amount corrected without a warning, a card
 * still being run again, a run that failed, a link no model read, and an
 * import saved before the record was kept; and two videos not saved, one
 * failed and one kept as a bookmark. The numbers are invented; the titles are the invented fixture recipes'.
 */
export const fixtureImportReport: ImportReport = {
  compareWith: ["standard", "gemma", "qwen"],
  cards: [
    {
      // A video whose recipe was only said: its audio and frames fetched, listened to and read.
      id: fixtureId(IMPORT_JOB_GROUP, 48),
      kind: "video",
      title: "Meat Loaf",
      slug: "meat-loaf",
      byHand: false,
      savedAt: "2026-11-25T18:40:00.000Z",
      profile: "standard",
      status: "completed",
      review: review("standard", {
        ingredients: { same: 7, moved: 0, changed: 1, added: 0, removed: 0 },
      }),
      error: null,
      milliseconds: 38_000,
      neurons: 420,
      uncosted: 0,
      containerMs: 165_000,
      containerDollars: 0.00068,
      video: { platform: "tiktok", from: ["post", "heard", "screen"], bookmark: false, why: null },
      comparisons: [],
    },
    {
      id: fixtureId(IMPORT_JOB_GROUP, 20),
      kind: "photo",
      card: 4,
      title: "Cardamom Sugar Cookies",
      slug: "cardamom-sugar-cookies",
      byHand: false,
      savedAt: "2026-11-24T09:12:00.000Z",
      profile: "standard",
      status: "completed",
      review: review("standard", {
        ingredients: { same: 7, moved: 0, changed: 1, added: 0, removed: 0 },
        amounts: { changed: 1, unflagged: 1 },
      }),
      error: null,
      milliseconds: 24_500,
      neurons: 310,
      uncosted: 0,
      containerMs: 0,
      containerDollars: 0,
      comparisons: [
        compared(21, "gemma", {
          review: review("gemma", {
            ingredients: { same: 6, moved: 0, changed: 2, added: 0, removed: 0 },
            steps: { same: 3, moved: 1, changed: 0, added: 0, removed: 1 },
          }),
          milliseconds: 11_200,
          neurons: 92,
        }),
        compared(22, "qwen", { milliseconds: 96_000, neurons: 640 }),
      ],
    },
    {
      id: fixtureId(IMPORT_JOB_GROUP, 23),
      kind: "photo",
      card: 3,
      title: "Lemony Red Lentil Soup",
      slug: "lemony-red-lentil-soup",
      byHand: false,
      savedAt: "2026-11-24T09:08:00.000Z",
      profile: "standard",
      status: "completed",
      review: review("standard"),
      error: null,
      milliseconds: 19_800,
      neurons: 280,
      uncosted: 0,
      containerMs: 0,
      containerDollars: 0,
      comparisons: [
        compared(24, "gemma", {
          review: review("gemma", {
            ingredients: { same: 7, moved: 0, changed: 1, added: 0, removed: 0 },
            steps: { same: 4, moved: 0, changed: 1, added: 0, removed: 0 },
          }),
          milliseconds: 9_400,
        }),
        compared(25, "qwen", { status: "running", review: null, milliseconds: 6_000, neurons: 40 }),
      ],
    },
    {
      id: fixtureId(IMPORT_JOB_GROUP, 26),
      kind: "text",
      title: "Sunday Beef and Bean Chili",
      slug: "sunday-beef-and-bean-chili",
      byHand: false,
      savedAt: "2026-11-23T18:40:00.000Z",
      profile: "standard",
      status: "completed",
      review: review("standard", {
        titleChanged: true,
        ingredients: { same: 9, moved: 0, changed: 2, added: 1, removed: 0 },
        steps: { same: 4, moved: 0, changed: 1, added: 0, removed: 1 },
      }),
      error: null,
      milliseconds: 14_000,
      neurons: 230,
      uncosted: 0,
      containerMs: 0,
      containerDollars: 0,
      comparisons: [
        compared(27, "gemma", {
          status: "failed",
          review: null,
          error: { code: "ai_unavailable", message: "The model took too long to answer." },
          milliseconds: 90_000,
          neurons: 0,
          uncosted: 1,
        }),
      ],
    },
    {
      id: fixtureId(IMPORT_JOB_GROUP, 28),
      kind: "url",
      title: "Buttermilk Pancakes",
      slug: "buttermilk-pancakes",
      byHand: false,
      savedAt: "2026-11-23T12:05:00.000Z",
      profile: null,
      status: "completed",
      review: review(null),
      error: null,
      milliseconds: 0,
      neurons: 0,
      uncosted: 0,
      containerMs: 0,
      containerDollars: 0,
      comparisons: [],
    },
    {
      // Could not be read under the profile in use, and was typed in from its photos. Another profile read it.
      id: fixtureId(IMPORT_JOB_GROUP, 30),
      kind: "photo",
      card: 2,
      title: "Roast Chicken with Lemon and Thyme",
      slug: "roast-chicken-with-lemon-and-thyme",
      byHand: true,
      savedAt: "2026-11-23T11:20:00.000Z",
      profile: "standard",
      status: "completed",
      review: null,
      error: null,
      milliseconds: 180_000,
      neurons: 30,
      uncosted: 2,
      containerMs: 0,
      containerDollars: 0,
      comparisons: [
        compared(31, "standard", {
          status: "failed",
          review: null,
          error: { code: "unreadable", message: "Nothing could be read from the photo." },
          milliseconds: 12_000,
          neurons: 40,
        }),
        compared(32, "gemma", {
          review: review("gemma", {
            ingredients: { same: 6, moved: 0, changed: 2, added: 0, removed: 0 },
          }),
          milliseconds: 10_500,
        }),
      ],
    },
    {
      id: fixtureId(IMPORT_JOB_GROUP, 29),
      kind: "photo",
      card: 1,
      title: "Cinnamon Toast",
      slug: null,
      byHand: false,
      savedAt: "2026-11-22T16:30:00.000Z",
      profile: "standard",
      status: "completed",
      review: null,
      error: null,
      milliseconds: 31_000,
      neurons: 0,
      uncosted: 0,
      containerMs: 0,
      containerDollars: 0,
      comparisons: [],
    },
  ],
  // A YouTube video that failed, and a Reel with no recipe, kept as a bookmark and waiting in review.
  unsavedVideos: [
    {
      id: fixtureId(IMPORT_JOB_GROUP, 49),
      platform: "instagram",
      status: "needs_review",
      video: {
        platform: "instagram",
        from: [],
        bookmark: true,
        why: "No recipe could be read from the post's text, which is beside it.",
      },
      error: null,
      at: "2026-11-25T19:05:00.000Z",
    },
    {
      id: fixtureId(IMPORT_JOB_GROUP, 50),
      platform: "youtube",
      status: "failed",
      video: null,
      error: { code: "retries_exhausted", message: "The site could not be reached." },
      at: "2026-11-25T19:00:00.000Z",
    },
  ],
};

/** A photographed card nothing could be read from, handed to the cook to type in from its photos. */
export const importByHand: ImportJob = {
  ...base,
  kind: "photo",
  id: fixtureId(IMPORT_JOB_GROUP, 33),
  status: "needs_review",
  stage: null,
  sourceUrl: null,
  result: {
    draft: RecipeDraft.parse({}),
    issues: [],
    sourceText: null,
    readBy: "hand",
    namedSites: [],
    note: null,
  },
  attempts: 1,
  card: 5,
  createdAt: "2026-11-23T10:05:00.000Z",
  updatedAt: "2026-11-23T10:08:00.000Z",
  finishedAt: "2026-11-23T10:08:00.000Z",
};

/*
 * Video imports (Phase 3). Every post, transcript and word on screen here is
 * invented, at example addresses; the platforms' own address shapes are kept
 * so that a video link reads as one.
 */

const videoBase = { ...base, kind: "video", attempts: 1 } as const;

/** A post whose own text holds the recipe: written up from it, nothing downloaded. */
export const videoPostText = `Weeknight garlic noodles 🍜 15 minutes start to finish

Ingredients:
- 200 g egg noodles
- 3 tbsp butter
- 6 cloves garlic, minced
- 2 tbsp soy sauce
- 1 tbsp brown sugar
- 2 spring onions, sliced

1. Boil the noodles until just tender, then drain.
2. Melt the butter and cook the garlic until golden.
3. Stir in the soy sauce and sugar, toss the noodles through and top with spring onion.

#noodles #weeknightdinner #easyrecipe`;

const garlicNoodlesDraft = RecipeDraft.parse({
  title: "Weeknight garlic noodles",
  totalTimeSeconds: 15 * 60,
  sourceName: "a_home_cook",
  sourceUrl: "https://www.tiktok.com/@a_home_cook/video/7400000000000000101",
  ingredientSections: [
    {
      items: [
        { originalText: "200 g egg noodles" },
        { originalText: "3 tbsp butter" },
        { originalText: "6 cloves garlic, minced" },
        { originalText: "2 tbsp soy sauce" },
        { originalText: "1 tbsp brown sugar" },
        { originalText: "2 spring onions, sliced" },
      ],
    },
  ],
  stepSections: [
    {
      steps: [
        { text: "Boil the noodles until just tender, then drain." },
        { text: "Melt the butter and cook the garlic until golden." },
        {
          text: "Stir in the soy sauce and sugar, toss the noodles through and top with spring onion.",
        },
      ],
    },
  ],
});

export const importVideoPost: ImportJob = {
  ...videoBase,
  id: fixtureId(IMPORT_JOB_GROUP, 40),
  platform: "tiktok",
  status: "needs_review",
  stage: null,
  sourceUrl: "https://www.tiktok.com/@a_home_cook/video/7400000000000000101",
  result: {
    draft: garlicNoodlesDraft,
    issues: checkDraft(garlicNoodlesDraft),
    sourceText: videoPostText,
    readBy: "ai",
    namedSites: [],
    note: null,
  },
  createdAt: "2026-12-02T18:10:00.000Z",
  updatedAt: "2026-12-02T18:10:30.000Z",
  finishedAt: "2026-12-02T18:10:30.000Z",
};

/**
 * A video whose recipe is spoken and shown, not written in the post: what was
 * said, the words on screen, and the post's one line, each under its label as
 * the Worker writes them (`videoSource()`).
 */
export const videoHeardText = `Post text:
The crispiest roast potatoes 🥔 full method in the video

Said in the video:
Right, roast potatoes. I'm using three pounds of floury potatoes, peeled and cut into big chunks. Into salted boiling water for ten minutes, then drain them and give them a really good shake in the pan to rough up the edges. Meanwhile, 100 ml of olive oil goes into the roasting tin, in a hot oven at 220 degrees. Carefully tip the potatoes into the hot oil, two teaspoons of salt over the top, and roast for 50 minutes, turning them halfway. Last ten minutes, throw in a few sprigs of rosemary.

Words on screen:
3 lb floury potatoes
80 ml olive oil
220°C · 50 min`;

const roastPotatoesDraft = RecipeDraft.parse({
  title: "The crispiest roast potatoes",
  totalTimeSeconds: 70 * 60,
  sourceName: "Sunday Kitchen",
  sourceUrl: "https://www.youtube.com/watch?v=ExAmPlE0001",
  ingredientSections: [
    {
      items: [
        { originalText: "3 lb floury potatoes, peeled and cut into big chunks" },
        { originalText: "80 ml olive oil" },
        { originalText: "two teaspoons of salt" },
        { originalText: "a few sprigs of rosemary" },
      ],
    },
  ],
  stepSections: [
    {
      steps: [
        { text: "Boil the potatoes in salted water for 10 minutes, then drain." },
        { text: "Shake them in the pan to rough up the edges." },
        { text: "Heat the oil in a roasting tin in the oven at 220°C." },
        {
          text: "Tip the potatoes into the hot oil, season with the salt and roast for 50 minutes, turning them halfway.",
        },
        { text: "Add the rosemary for the last 10 minutes." },
      ],
    },
  ],
  doubts: [
    {
      where: "ingredient:1",
      why: "The video says “100 ml of olive oil”, where the line says 80: check the amount.",
    },
    { where: "ingredient:2", why: "Heard in the video, not written anywhere: check the amount." },
    { where: "ingredient:3", why: "Heard in the video, not written anywhere: check the amount." },
  ],
});

export const importVideoHeard: ImportJob = {
  ...videoBase,
  id: fixtureId(IMPORT_JOB_GROUP, 41),
  platform: "youtube",
  status: "needs_review",
  stage: null,
  sourceUrl: "https://www.youtube.com/watch?v=ExAmPlE0001",
  result: {
    draft: roastPotatoesDraft,
    issues: checkDraft(roastPotatoesDraft),
    sourceText: videoHeardText,
    readBy: "ai",
    namedSites: [],
    note: null,
  },
  createdAt: "2026-12-02T18:20:00.000Z",
  updatedAt: "2026-12-02T18:22:40.000Z",
  finishedAt: "2026-12-02T18:22:40.000Z",
};

/** A bookmark: a video's title and link, with the words it was read from beside it, and why. */
function videoBookmark(
  id: number,
  platform: "tiktok" | "instagram" | "youtube" | "facebook",
  sourceUrl: string,
  title: string,
  words: string,
  note: string,
  namedSites: string[] = [],
): ImportJob {
  const draft = RecipeDraft.parse({ title, sourceUrl });
  return {
    ...videoBase,
    id: fixtureId(IMPORT_JOB_GROUP, id),
    platform,
    status: "needs_review",
    stage: null,
    sourceUrl,
    result: { draft, issues: [], sourceText: words, readBy: "link", namedSites, note },
    createdAt: "2026-12-02T18:30:00.000Z",
    updatedAt: "2026-12-02T18:30:20.000Z",
    finishedAt: "2026-12-02T18:30:20.000Z",
  };
}

/** A video the platform would not hand over: its post's text holds no recipe. */
export const importVideoRefused = videoBookmark(
  42,
  "instagram",
  "https://www.instagram.com/reel/ExAmPlE0002/",
  "Instagram video by a_home_cook",
  "Sunday lunch sorted 🙌 save this one for later! #sundaylunch #comfortfood",
  "The site turned the app away for this video. It is kept as a link.",
);

/**
 * A video with no recipe in it anywhere: a bookmark, with what was heard
 * beside it, so the cook can see there was none.
 */
export const importVideoBookmark = videoBookmark(
  43,
  "tiktok",
  "https://www.tiktok.com/@a_home_cook/video/7400000000000000102",
  "Taste test: five supermarket pestos",
  videoSource({
    post: "Which one wins? 👀 #tastetest #pesto",
    captions: "",
    heard:
      "Okay, five pestos from the supermarket. Number one, way too salty. Number three is fine. Number four, that is the winner for me.",
    screen: "",
  }),
  "No recipe could be read from what was said and seen in the video, which is beside it. It is kept as a link.",
);

/** A post that names the cook's own site, where the recipe is: offered in review, first. */
export const importVideoSite = videoBookmark(
  44,
  "facebook",
  "https://www.facebook.com/watch/?v=1000000000000001",
  "Easy chicken traybake",
  "Easy chicken traybake for busy nights. Recipe on cooking.example.com #dinner #traybake",
  "No recipe could be read from the post's text, which is beside it. It is kept as a link.",
  ["https://cooking.example.com"],
);

/** Videos on their way in, one at each stage the list names. Newest first. */
export const fixtureVideoImports: ImportJob[] = [
  {
    ...videoBase,
    id: fixtureId(IMPORT_JOB_GROUP, 45),
    platform: "youtube",
    status: "running",
    stage: "listen:2",
    sourceUrl: "https://www.youtube.com/watch?v=ExAmPlE0003",
    createdAt: "2026-12-02T18:40:00.000Z",
    updatedAt: "2026-12-02T18:41:30.000Z",
  },
  {
    ...videoBase,
    id: fixtureId(IMPORT_JOB_GROUP, 46),
    platform: "instagram",
    status: "running",
    stage: "download",
    sourceUrl: "https://www.instagram.com/reel/ExAmPlE0004/",
    createdAt: "2026-12-02T18:39:00.000Z",
    updatedAt: "2026-12-02T18:39:10.000Z",
  },
  {
    ...videoBase,
    id: fixtureId(IMPORT_JOB_GROUP, 47),
    platform: "tiktok",
    status: "running",
    stage: "frames",
    sourceUrl: "https://www.tiktok.com/@a_home_cook/video/7400000000000000103",
    createdAt: "2026-12-02T18:38:00.000Z",
    updatedAt: "2026-12-02T18:39:50.000Z",
  },
  importVideoHeard,
  importVideoSite,
];
