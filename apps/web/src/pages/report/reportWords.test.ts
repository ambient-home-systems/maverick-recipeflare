import type {
  ImportReview,
  ImportRun,
  ReportCard,
  ReviewCount,
  UnsavedVideo,
} from "@recipeflare/schema";
import { describe, expect, it } from "vitest";
import {
  amountWarning,
  changesDetail,
  changesHeadline,
  costWords,
  dollarWords,
  effortWords,
  fetcherWords,
  platformSums,
  platformWordsOf,
  readFromWords,
  runStatus,
  summarise,
  sumWords,
  tookWords,
  videoLines,
  videoTable,
} from "./reportWords";

const count = (changes: Partial<ReviewCount> = {}): ReviewCount => ({
  same: 5,
  moved: 0,
  changed: 0,
  added: 0,
  removed: 0,
  ...changes,
});
const review = (changes: Partial<ImportReview> = {}): ImportReview => ({
  profile: "standard",
  titleChanged: false,
  ingredients: count(),
  steps: count(),
  amounts: { changed: 0, unflagged: 0 },
  at: "2026-11-24T09:00:00.000Z",
  ...changes,
});
const run = (profile: string | null, changes: Partial<ImportRun> = {}): ImportRun => ({
  id: crypto.randomUUID(),
  profile,
  status: "compared",
  review: review({ profile }),
  error: null,
  milliseconds: 10_000,
  neurons: 100,
  uncosted: 0,
  containerMs: 0,
  containerDollars: 0,
  ...changes,
});
const card = (changes: Partial<ReportCard> = {}): ReportCard => ({
  ...run("standard", { status: "completed" }),
  kind: "photo",
  title: "A Card",
  slug: "a-card",
  byHand: false,
  savedAt: "2026-11-24T09:00:00.000Z",
  comparisons: [],
  ...changes,
});

describe("what a review says", () => {
  it("says there were no changes, and nothing more", () => {
    expect(changesHeadline(review())).toBe("No changes");
    expect(changesDetail(review())).toBe("");
    expect(amountWarning(review())).toBeNull();
  });

  it("counts lines and steps together, and says where they were", () => {
    const changed = review({
      titleChanged: true,
      ingredients: count({ changed: 1, added: 1 }),
      steps: count({ removed: 1, moved: 2 }),
    });

    expect(changesHeadline(changed)).toBe("5 changes");
    expect(changesDetail(changed)).toBe(
      "Ingredients: 1 changed, 1 added. Steps: 1 removed, 2 moved. Title changed.",
    );
    expect(changesHeadline(review({ steps: count({ changed: 1 }) }))).toBe("1 change");
  });

  it("warns of an amount that was corrected with no doubt raised", () => {
    expect(amountWarning(review({ amounts: { changed: 2, unflagged: 1 } }))).toBe(
      "1 amount was corrected that the import had not doubted.",
    );
    expect(amountWarning(review({ amounts: { changed: 2, unflagged: 2 } }))).toBe(
      "2 amounts were corrected that the import had not doubted.",
    );
    // One the import had doubted is the review doing its job.
    expect(amountWarning(review({ amounts: { changed: 1, unflagged: 0 } }))).toBeNull();
  });

  it("gives a time a person would say", () => {
    expect(tookWords(400)).toBe("1 second");
    expect(tookWords(24_500)).toBe("25 seconds");
    expect(tookWords(96_000)).toBe("2 minutes");
  });

  it("gives a cost in Neurons and in dollars, to figures that matter", () => {
    expect(costWords(310)).toBe("310 Neurons ($0.0034)");
    expect(costWords(1)).toBe("1 Neuron ($0.000011)");
    expect(costWords(0)).toBe("under 1 Neuron");
    expect(costWords(12_400)).toBe("12,400 Neurons ($0.14)");
    expect(dollarWords(0.0999)).toBe("$0.10");
    expect(dollarWords(4.5)).toBe("$4.50");
  });

  it("says what the AI took and cost, and what it could not count", () => {
    const counted = { milliseconds: 29_000, neurons: 310, uncosted: 0 };

    expect(effortWords(counted)).toBe("The AI took 29 seconds and cost 310 Neurons ($0.0034).");
    expect(effortWords(counted, true)).toBe(
      "For each import the AI took 29 seconds and cost 310 Neurons ($0.0034).",
    );
    expect(effortWords({ ...counted, uncosted: 2 })).toBe(
      "The AI took 29 seconds and cost 310 Neurons ($0.0034). 2 calls whose cost is not known are not counted.",
    );
    // Nothing could be counted: no cost is given, rather than one of nothing.
    expect(effortWords({ ...counted, neurons: 0, uncosted: 1 })).toBe(
      "The AI took 29 seconds. 1 call whose cost is not known is not counted.",
    );
    // No model was asked: a link read from its page's own data.
    expect(effortWords({ milliseconds: 0, neurons: 0, uncosted: 0 })).toBe("");
  });

  it("says how long a video's fetcher was up, and the most it cost", () => {
    const fetched = { containerMs: 165_000, containerDollars: 0.00068 };

    expect(fetcherWords(fetched)).toBe(
      "The video fetcher was up 3 minutes: at most $0.00068 past what Workers Paid includes.",
    );
    expect(fetcherWords(fetched, true)).toBe(
      "For each video the fetcher was up 3 minutes: at most $0.00068 past what Workers Paid includes.",
    );
    // A card, a page, or a video whose fetcher was never reached.
    expect(fetcherWords({ containerMs: 0, containerDollars: 0 })).toBe("");
  });

  it("says what a comparison with no result is doing, or why it has none", () => {
    expect(runStatus(run("gemma", { status: "queued", review: null }))).toBe("Waiting to start");
    expect(runStatus(run("gemma", { status: "running", review: null }))).toBe("Reading it again");
    expect(
      runStatus(
        run("gemma", {
          status: "failed",
          review: null,
          error: { code: "ai_unavailable", message: "The model took too long to answer." },
        }),
      ),
    ).toBe("Could not be compared. The model took too long to answer.");
  });
});

describe("the report added up", () => {
  const cards = [
    // Saved with four changes; gemma made two on the same card, qwen none.
    card({
      review: review({ ingredients: count({ changed: 3 }), steps: count({ added: 1 }) }),
      comparisons: [
        run("gemma", {
          review: review({ steps: count({ changed: 2 }) }),
          milliseconds: 30_000,
          neurons: 80,
        }),
        run("qwen", { milliseconds: 60_000, neurons: 650, uncosted: 1 }),
      ],
    }),
    // Saved as read, but for an amount nobody had doubted; gemma is still at work on it.
    card({
      review: review({
        ingredients: count({ changed: 1 }),
        amounts: { changed: 1, unflagged: 1 },
      }),
      neurons: 301,
      comparisons: [run("gemma", { status: "running", review: null, milliseconds: 0 })],
    }),
    // Saved before the record was kept.
    card({ review: null }),
  ];

  it("adds up the cook's own reviews first, then each profile by name", () => {
    expect(summarise(cards)).toEqual([
      // Two measured: 4 + 1 changes. Neither is minor fixes: one has four, one an unflagged amount.
      {
        profile: null,
        cards: 2,
        unread: 0,
        changes: 5,
        minor: 0,
        unflagged: 1,
        milliseconds: 10_000,
        // 100 and 301, each to the nearest Neuron.
        neurons: 201,
        uncosted: 0,
        containerMs: 0,
        containerDollars: 0,
      },
      {
        profile: "gemma",
        cards: 1,
        unread: 0,
        changes: 2,
        minor: 1,
        unflagged: 0,
        milliseconds: 30_000,
        neurons: 80,
        uncosted: 0,
        containerMs: 0,
        containerDollars: 0,
      },
      {
        profile: "qwen",
        cards: 1,
        unread: 0,
        changes: 0,
        minor: 1,
        unflagged: 0,
        milliseconds: 60_000,
        neurons: 650,
        uncosted: 1,
        containerMs: 0,
        containerDollars: 0,
      },
    ]);
  });

  it("averages a fetcher's time over the videos alone", () => {
    const [own] = summarise([
      card({ kind: "video", containerMs: 120_000, containerDollars: 0.0004 }),
      card({ kind: "video", containerMs: 180_000, containerDollars: 0.0006 }),
      card(),
    ]);

    expect(own).toMatchObject({ cards: 3, containerMs: 150_000 });
    expect(own?.containerDollars).toBeCloseTo(0.0005);
  });

  it("leaves out a name with nothing measured yet", () => {
    expect(summarise([card({ review: null })])).toEqual([]);
  });

  it("counts what could not be read: typed in by hand, or a run that failed", () => {
    const unread = [
      // Nothing was read from it, so it was typed in; standard failed on it again, gemma read it.
      card({
        review: null,
        byHand: true,
        comparisons: [
          run("standard", {
            status: "failed",
            review: null,
            error: { code: "unreadable", message: "Nothing could be read from the photo." },
          }),
          run("gemma", { review: review({ ingredients: count({ changed: 1 }) }) }),
        ],
      }),
    ];

    const [own, gemma, standard] = summarise(unread);

    // Nothing measured for the cook or for standard, and both are still said.
    expect(own).toMatchObject({ profile: null, cards: 0, unread: 1 });
    expect(own && sumWords(own)).toBe("1 could not be read and was typed in by hand.");
    expect(standard).toMatchObject({ profile: "standard", cards: 0, unread: 1 });
    expect(standard && sumWords(standard)).toBe("1 could not be read.");
    expect(gemma && sumWords(gemma)).toBe("1 import. 1 change. 1 of 1 within minor fixes.");
  });

  it("says a sum in a sentence", () => {
    const [own, gemma] = summarise(cards);

    expect(own && sumWords(own)).toBe(
      "2 imports. 5 changes, 2.5 each. 0 of 2 within minor fixes. 1 amount corrected without a warning.",
    );
    expect(gemma && sumWords(gemma)).toBe("1 import. 2 changes. 1 of 1 within minor fixes.");
  });
});

describe("the videos, as the gate run's sheet has them", () => {
  const video = (changes: Partial<ReportCard> = {}): ReportCard =>
    card({
      kind: "video",
      title: "Garlic Noodles",
      video: { platform: "tiktok", from: ["post", "heard", "screen"], bookmark: false, why: null },
      ...changes,
    });
  const unsaved = (changes: Partial<UnsavedVideo>): UnsavedVideo => ({
    id: crypto.randomUUID(),
    platform: "youtube",
    status: "queued",
    video: null,
    error: null,
    at: "2026-11-24T10:00:00.000Z",
    ...changes,
  });

  it("says what a video was read from, and nothing for a bookmark", () => {
    expect(readFromWords({ platform: "tiktok", from: ["heard"], bookmark: false, why: null })).toBe(
      "said",
    );
    expect(
      readFromWords({
        platform: "tiktok",
        from: ["post", "captions", "screen"],
        bookmark: false,
        why: null,
      }),
    ).toBe("post text, captions and on screen");
    expect(readFromWords({ platform: "instagram", from: [], bookmark: true, why: null })).toBe(
      "nothing",
    );
    expect(readFromWords(null)).toBe("");
  });

  it("lists saved and unsaved videos together, newest first, and leaves out every other import", () => {
    const lines = videoLines(
      [
        card({ title: "A Card" }),
        video({ savedAt: "2026-11-24T09:00:00.000Z" }),
        video({
          title: "Just a Link",
          savedAt: "2026-11-24T11:00:00.000Z",
          review: null,
          video: { platform: "instagram", from: [], bookmark: true, why: "The post is private." },
        }),
      ],
      [
        unsaved({ status: "running", at: "2026-11-24T12:00:00.000Z" }),
        unsaved({
          status: "failed",
          error: { code: "ai_limit", message: "Limit" },
          at: "2026-11-24T10:00:00.000Z",
        }),
        unsaved({
          platform: "facebook",
          status: "needs_review",
          video: { platform: "facebook", from: ["captions"], bookmark: false, why: null },
          at: "2026-11-24T08:00:00.000Z",
        }),
      ],
    );

    expect(lines.map((line) => [line.platform, line.reached, line.changes])).toEqual([
      ["YouTube", "Still importing", ""],
      ["Instagram", "Bookmark, saved: The post is private.", ""],
      [
        "YouTube",
        "Failed: Today's allowance for importing with AI is used up. Try again tomorrow.",
        "",
      ],
      // None is within anything: "minor fixes" is said only of changes.
      ["TikTok", "Draft, saved", "No changes"],
      ["Facebook", "Draft, waiting in review", ""],
    ]);
    expect(lines[4]?.from).toBe("captions");
  });

  it("counts each platform's videos, and the drafts saved within minor fixes", () => {
    const heavy = review({ steps: count({ changed: 4 }) });
    const lines = videoLines(
      [
        video(),
        video({ review: heavy }),
        video({ review: null, video: { platform: "tiktok", from: [], bookmark: true, why: null } }),
      ],
      [unsaved({ status: "failed", error: { code: "x", message: "Broke" } })],
    );

    const sums = platformSums(lines);

    // In the order of each platform's newest video: the failed one is the newest here.
    expect(sums.map((sum) => [sum.platform, platformWordsOf(sum)])).toEqual([
      ["YouTube", "1 video. 1 failed."],
      ["TikTok", "3 videos. 2 drafts, 1 bookmark. 1 of 2 drafts saved within minor fixes."],
    ]);
  });

  it("numbers the videos newest first, and says where each opens", () => {
    const lines = videoLines(
      [video({ slug: "garlic-noodles", savedAt: "2026-11-24T09:00:00.000Z" })],
      [
        unsaved({ id: "waiting", status: "needs_review", at: "2026-11-24T12:00:00.000Z" }),
        unsaved({ status: "running", at: "2026-11-24T10:00:00.000Z" }),
      ],
    );

    expect(lines.map((line) => [line.number, line.open])).toEqual([
      [1, { review: "waiting" }],
      [2, null],
      [3, { recipe: "garlic-noodles" }],
    ]);
    expect(videoTable(lines).split("\n")[4]).toMatch(/^\| 3 \| TikTok \| Garlic Noodles /);
  });

  it("says what a bookmark was read and found empty from", () => {
    const [line] = videoLines(
      [
        video({
          review: null,
          video: {
            platform: "tiktok",
            from: ["post", "heard"],
            bookmark: true,
            why: "No recipe could be read from what was said and seen in the video, which is beside it.",
          },
        }),
      ],
      [],
    );
    expect(line?.from).toBe("post text and said");
  });

  it("says a waiting bookmark's why, and minor fixes only of changes", () => {
    const lines = videoLines(
      [video({ review: review({ steps: count({ changed: 1 }) }) })],
      [
        unsaved({
          status: "needs_review",
          video: { platform: "youtube", from: [], bookmark: true, why: "The post is gone." },
        }),
      ],
    );

    expect(lines.map((line) => [line.reached, line.changes])).toEqual([
      ["Bookmark, waiting in review: The post is gone.", ""],
      ["Draft, saved", "1 change, minor fixes"],
    ]);
  });

  it("keeps links out of the table, and a post's whole text out of a title", () => {
    const post =
      "9.2K views · 230 reactions / This easy, creamy chicken is my go-to dinner party recipe, and the sauce is lovely. Recipe at: https://exam";
    const lines = videoLines(
      [
        video({
          title: post,
          review: null,
          video: {
            platform: "facebook",
            from: [],
            bookmark: true,
            why: "No recipe could be read from www.example.com.",
          },
        }),
      ],
      [],
    );

    const row = videoTable(lines).split("\n")[2] ?? "";
    expect(row).toBe(
      "| 1 | Facebook | 9.2K views · 230 reactions / This easy, creamy chicken is my go-to dinner… | nothing | Bookmark, saved: No recipe could be read from [link] | — |  |",
    );
    expect(row).not.toMatch(/https?:|www\./);
  });

  it("makes a table with a column left for workarounds, whose cells cannot break it", () => {
    const lines = videoLines(
      [
        video({
          title: "Noodles | quick\nversion",
          review: review({ amounts: { changed: 1, unflagged: 1 } }),
        }),
      ],
      [],
    );

    expect(videoTable(lines).split("\n")).toEqual([
      "| # | Platform | Recipe | Read from | Reached review as | Changes in review | Workaround |",
      "| --- | --- | --- | --- | --- | --- | --- |",
      // An amount corrected without a warning is not minor fixes, however few the changes.
      "| 1 | TikTok | Noodles / quick version | post text, said and on screen | Draft, saved | No changes. 1 amount was corrected that the import had not doubted. |  |",
    ]);
  });
});
