import {
  DOLLARS_PER_NEURON,
  type ImportReview,
  type ImportRun,
  isMinorFixes,
  type ReportCard,
  type ReportVideo,
  type ReviewCount,
  reviewChanges,
  type UnsavedVideo,
  withoutLinks,
} from "@recipeflare/schema";
import { importFailure, PLATFORMS } from "../recipes/ImportRow";

/**
 * The report's words and sums, as plain functions. The screen only lays them
 * out, so what a number means is said, and tested, here.
 */

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

/** "1 changed, 2 added": what became of one list, leaving out what did not happen. */
function ofList(count: ReviewCount): string {
  return [
    count.changed > 0 ? `${count.changed} changed` : "",
    count.added > 0 ? `${count.added} added` : "",
    count.removed > 0 ? `${count.removed} removed` : "",
    count.moved > 0 ? `${count.moved} moved` : "",
  ]
    .filter((part) => part !== "")
    .join(", ");
}

/** "3 changes", or "No changes" for a draft that was right as it stood. */
export function changesHeadline(review: ImportReview): string {
  const changes = reviewChanges(review);
  return changes === 0 ? "No changes" : plural(changes, "change");
}

/** Where the changes were: "Ingredients: 1 changed, 1 added. Steps: 1 removed. Title changed." */
export function changesDetail(review: ImportReview): string {
  const lines = ofList(review.ingredients);
  const steps = ofList(review.steps);
  return [
    lines ? `Ingredients: ${lines}.` : "",
    steps ? `Steps: ${steps}.` : "",
    review.titleChanged ? "Title changed." : "",
  ]
    .filter((part) => part !== "")
    .join(" ");
}

/** The warning a review carries when an amount was put right that the draft had raised no doubt about. */
export function amountWarning(review: ImportReview): string | null {
  const count = review.amounts.unflagged;
  if (count === 0) {
    return null;
  }
  return count === 1
    ? "1 amount was corrected that the import had not doubted."
    : `${count} amounts were corrected that the import had not doubted.`;
}

/** "41 seconds", "2 minutes": how long the models took, to the nearest that matters. */
export function tookWords(milliseconds: number): string {
  const seconds = Math.round(milliseconds / 1000);
  if (seconds < 90) {
    return plural(Math.max(1, seconds), "second");
  }
  return plural(Math.round(seconds / 60), "minute");
}

/** "$0.0034", "$1.20": dollars to two figures that matter, or to the cent from ten cents up. */
export function dollarWords(dollars: number): string {
  return `$${dollars >= 0.1 ? dollars.toFixed(2) : dollars.toPrecision(2)}`;
}

/** "310 Neurons ($0.0034)": what model calls cost, in what Workers AI bills in and in dollars. */
export function costWords(neurons: number): string {
  if (neurons < 1) {
    return "under 1 Neuron";
  }
  const unit = neurons === 1 ? "Neuron" : "Neurons";
  return `${neurons.toLocaleString("en")} ${unit} (${dollarWords(neurons * DOLLARS_PER_NEURON)})`;
}

/** "3 calls whose cost is not known are not counted.", or nothing when every call was counted. */
export function uncostedWords(uncosted: number): string {
  if (uncosted === 0) {
    return "";
  }
  return uncosted === 1
    ? "1 call whose cost is not known is not counted."
    : `${uncosted} calls whose cost is not known are not counted.`;
}

/**
 * "The AI took 29 seconds and cost 310 Neurons ($0.0034).": what an import's
 * model calls took and cost. `each` says it of every import, for a sum. Nothing
 * when no model was asked; no cost when none of the calls could be counted.
 */
export function effortWords(
  { milliseconds, neurons, uncosted }: { milliseconds: number; neurons: number; uncosted: number },
  each = false,
): string {
  if (milliseconds === 0 && neurons === 0 && uncosted === 0) {
    return "";
  }
  const lead = each ? "For each import the AI took" : "The AI took";
  const took = `${lead} ${tookWords(milliseconds)}`;
  const counted = neurons > 0 || uncosted === 0;
  return [counted ? `${took} and cost ${costWords(neurons)}.` : `${took}.`, uncostedWords(uncosted)]
    .filter((part) => part !== "")
    .join(" ");
}

/**
 * "The video fetcher was up 3 minutes: at most $0.00052 past what Workers Paid
 * includes.": a video's Container time, at work and then waiting to sleep, and
 * the most it can have cost. `each` says it of every video, for a sum. Nothing
 * when no Container was asked anything.
 */
export function fetcherWords(
  { containerMs, containerDollars }: { containerMs: number; containerDollars: number },
  each = false,
): string {
  if (containerMs === 0) {
    return "";
  }
  const lead = each ? "For each video the fetcher was up" : "The video fetcher was up";
  return `${lead} ${tookWords(containerMs)}: at most ${dollarWords(containerDollars)} past what Workers Paid includes.`;
}

/** What a comparison is doing, or how it ended, when it has no review to show. */
export function runStatus(run: ImportRun): string {
  switch (run.status) {
    case "queued":
      return "Waiting to start";
    case "running":
      return "Reading it again";
    case "failed":
      return `Could not be compared. ${run.error?.message ?? ""}`.trim();
    default:
      return "Not compared";
  }
}

export const isUnderWay = (run: ImportRun) => run.status === "queued" || run.status === "running";

/** One line of the summary: everything measured under one name, added up. */
export type ReportSum = {
  /** A profile's name, or null for the cook's own reviews. */
  profile: string | null;
  cards: number;
  changes: number;
  /** How many of the cards were minor fixes. */
  minor: number;
  /** Amounts corrected that the draft had not doubted, over all the cards. */
  unflagged: number;
  /** The models' time for a card, on average. */
  milliseconds: number;
  /** What the models' calls cost for a card, on average, in Neurons. */
  neurons: number;
  /** Calls whose cost is not known, over all the cards: left out of `neurons`. */
  uncosted: number;
  /** The fetcher's Container time for a video, on average, over the cards that used it. */
  containerMs: number;
  /** What that time cost for a video, at most, on average, in dollars. */
  containerDollars: number;
  /**
   * Cards with nothing to measure because nothing was read: for the cook's own
   * reviews, those typed in by hand; for a profile, runs that failed.
   */
  unread: number;
};

const average = (values: readonly number[]) =>
  values.length === 0
    ? 0
    : Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);

function sumOf(profile: string | null, runs: readonly ImportRun[], unread: number): ReportSum {
  const measured = runs.flatMap((run) => (run.review ? [{ review: run.review, run }] : []));
  // A Container is a video's alone, so its time is averaged over the videos, not every card.
  const fetched = measured.filter(({ run }) => run.containerMs > 0);
  const dollars = fetched.reduce((sum, { run }) => sum + run.containerDollars, 0);
  return {
    profile,
    cards: measured.length,
    unread,
    changes: measured.reduce((sum, { review }) => sum + reviewChanges(review), 0),
    minor: measured.filter(({ review }) => isMinorFixes(review)).length,
    unflagged: measured.reduce((sum, { review }) => sum + review.amounts.unflagged, 0),
    milliseconds: average(measured.map(({ run }) => run.milliseconds)),
    neurons: average(measured.map(({ run }) => run.neurons)),
    uncosted: measured.reduce((sum, { run }) => sum + run.uncosted, 0),
    containerMs: average(fetched.map(({ run }) => run.containerMs)),
    containerDollars: fetched.length === 0 ? 0 : dollars / fetched.length,
  };
}

/**
 * The report added up: the cook's own reviews first, then each profile the
 * cards were run again with, by name. A name with nothing measured is left out.
 */
export function summarise(cards: readonly ReportCard[]): ReportSum[] {
  const byProfile = new Map<string, ImportRun[]>();
  for (const run of cards.flatMap((card) => card.comparisons)) {
    if (run.profile !== null) {
      byProfile.set(run.profile, [...(byProfile.get(run.profile) ?? []), run]);
    }
  }
  return [
    sumOf(null, cards, cards.filter((card) => card.byHand).length),
    ...[...byProfile.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([profile, runs]) =>
        sumOf(profile, runs, runs.filter((run) => run.status === "failed").length),
      ),
  ].filter((sum) => sum.cards > 0 || sum.unread > 0);
}

/** "20 imports. 31 changes, 1.6 each. 17 of 20 within minor fixes. 2 amounts corrected without a warning." */
export function sumWords(sum: ReportSum): string {
  // What could not be read is said last, and by itself when nothing else was measured.
  const unread =
    sum.unread === 0
      ? ""
      : sum.profile === null
        ? `${sum.unread} could not be read and ${sum.unread === 1 ? "was" : "were"} typed in by hand.`
        : `${sum.unread} could not be read.`;
  if (sum.cards === 0) {
    return unread;
  }
  const each = (sum.changes / sum.cards).toFixed(1).replace(/\.0$/, "");
  return [
    `${plural(sum.cards, "import")}.`,
    sum.cards === 1
      ? `${plural(sum.changes, "change")}.`
      : `${plural(sum.changes, "change")}, ${each} each.`,
    `${sum.minor} of ${sum.cards} within minor fixes.`,
    sum.unflagged > 0 ? `${plural(sum.unflagged, "amount")} corrected without a warning.` : "",
    unread,
  ]
    .filter((part) => part !== "")
    .join(" ");
}

/** Each part of a video's words, as the report says it was read from it. */
const PART_WORDS: Record<ReportVideo["from"][number], string> = {
  post: "post text",
  captions: "captions",
  heard: "said",
  screen: "on screen",
};

/** "post text, said and on screen"; "nothing" for a bookmark that had nothing to read. */
export function readFromWords(video: ReportVideo | null | undefined): string {
  const parts = (video?.from ?? []).map((part) => PART_WORDS[part]);
  if (parts.length === 0) {
    return video ? "nothing" : "";
  }
  return parts.length === 1
    ? (parts[0] ?? "")
    : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

/** How far a video got, in a word or two, for the tally. */
export type VideoOutcome = "draft" | "bookmark" | "failed" | "importing";

/**
 * One video, as the gate run's sheet has it: its platform, what it was read
 * from, how it reached review, and what review changed. Never its link.
 */
export type VideoLine = {
  id: string;
  /** Its place in the list, newest first: the same number on the screen and in the table. */
  number: number;
  /** Where it can be opened: the recipe it was saved as, or its review while it waits there. */
  open: { recipe: string } | { review: string } | null;
  platform: string;
  title: string;
  from: string;
  outcome: VideoOutcome;
  /** "Draft, saved", "Failed: The site could not be reached…" */
  reached: string;
  /** "2 changes, minor fixes"; empty when nothing was saved, or a bookmark, which keeps no record. */
  changes: string;
  /** Whether review's changes were minor fixes; null when there was nothing to measure. */
  minor: boolean | null;
  /** Set when an amount was corrected that the import had not doubted. */
  warning: string | null;
};

const platformWords = (platform: ReportVideo["platform"]) =>
  platform ? PLATFORMS[platform] : "Video";

/** "Bookmark, saved: The post is private." A draft has no why. */
function withWhy(reached: string, video: ReportVideo | null | undefined): string {
  return video?.bookmark && video.why ? `${reached}: ${video.why}` : reached;
}

/** "2 changes, minor fixes"; "No changes" alone, since none is within anything. */
function changesWords(review: ImportReview): string {
  const minor = reviewChanges(review) > 0 && isMinorFixes(review);
  return `${changesHeadline(review)}${minor ? ", minor fixes" : ""}`;
}

/** Every video in the report, saved or not, newest first. */
export function videoLines(
  cards: readonly ReportCard[],
  unsaved: readonly UnsavedVideo[],
): VideoLine[] {
  const saved = cards
    .filter((card) => card.kind === "video")
    .map((card): Unnumbered => {
      const bookmark = card.video?.bookmark ?? false;
      const review = card.review;
      return {
        id: card.id,
        open: card.slug ? { recipe: card.slug } : null,
        at: card.savedAt,
        platform: platformWords(card.video?.platform ?? null),
        title: card.title || "Untitled",
        from: readFromWords(card.video),
        outcome: bookmark ? "bookmark" : "draft",
        reached: withWhy(bookmark ? "Bookmark, saved" : "Draft, saved", card.video),
        changes: review ? changesWords(review) : "",
        minor: review ? isMinorFixes(review) : null,
        warning: review ? amountWarning(review) : null,
      };
    });
  const open = unsaved.map((video): Unnumbered => {
    const outcome: VideoOutcome =
      video.status === "failed"
        ? "failed"
        : video.status === "needs_review"
          ? video.video?.bookmark
            ? "bookmark"
            : "draft"
          : "importing";
    const reached =
      outcome === "failed"
        ? `Failed: ${importFailure(video)}`
        : outcome === "importing"
          ? "Still importing"
          : withWhy(
              `${outcome === "bookmark" ? "Bookmark" : "Draft"}, waiting in review`,
              video.video,
            );
    return {
      id: video.id,
      open: video.status === "needs_review" ? { review: video.id } : null,
      at: video.at,
      platform: platformWords(video.platform),
      title: "Not saved yet",
      from: readFromWords(video.video),
      outcome,
      reached,
      changes: "",
      minor: null,
      warning: null,
    };
  });
  return [...saved, ...open]
    .sort((a, b) => b.at.localeCompare(a.at))
    .map(({ at: _at, ...line }, index) => ({ ...line, number: index + 1 }));
}

/** A line before it has its place in the list, with when it was saved or last moved. */
type Unnumbered = Omit<VideoLine, "number"> & { at: string };

/** One platform's videos, counted. */
export type PlatformSum = {
  platform: string;
  videos: number;
  drafts: number;
  bookmarks: number;
  failed: number;
  importing: number;
  /** Drafts saved with a record of what review changed, and how many of those were minor fixes. */
  measured: number;
  minor: number;
};

/** The videos counted by platform, in the order of each platform's newest video. */
export function platformSums(lines: readonly VideoLine[]): PlatformSum[] {
  const sums = new Map<string, PlatformSum>();
  for (const line of lines) {
    const sum = sums.get(line.platform) ?? {
      platform: line.platform,
      videos: 0,
      drafts: 0,
      bookmarks: 0,
      failed: 0,
      importing: 0,
      measured: 0,
      minor: 0,
    };
    sum.videos += 1;
    if (line.outcome === "draft") sum.drafts += 1;
    if (line.outcome === "bookmark") sum.bookmarks += 1;
    if (line.outcome === "failed") sum.failed += 1;
    if (line.outcome === "importing") sum.importing += 1;
    if (line.outcome === "draft" && line.minor !== null) {
      sum.measured += 1;
      if (line.minor) sum.minor += 1;
    }
    sums.set(line.platform, sum);
  }
  return [...sums.values()];
}

/** "5 videos. 3 drafts, 1 bookmark, 1 failed. 2 of 3 drafts saved within minor fixes." */
export function platformWordsOf(sum: PlatformSum): string {
  const reached = [
    sum.drafts > 0 ? plural(sum.drafts, "draft") : "",
    sum.bookmarks > 0 ? plural(sum.bookmarks, "bookmark") : "",
    sum.failed > 0 ? `${sum.failed} failed` : "",
    sum.importing > 0 ? `${sum.importing} still importing` : "",
  ]
    .filter((part) => part !== "")
    .join(", ");
  return [
    `${plural(sum.videos, "video")}.`,
    reached ? `${reached}.` : "",
    sum.measured > 0
      ? `${sum.minor} of ${plural(sum.measured, "draft")} saved within minor fixes.`
      : "",
  ]
    .filter((part) => part !== "")
    .join(" ");
}

/** A title cell's length: a bookmark's title can be a whole post's text. */
const TITLE_CELL = 80;

/** A table cell: one line, no bar to break the table, and no link. */
const cell = (text: string) => withoutLinks(text).replace(/\s+/g, " ").replace(/\|/g, "/").trim();

/** A title cut to a cell's length, at a word, with "…". */
function titleCell(title: string): string {
  const one = cell(title);
  if (one.length <= TITLE_CELL) {
    return one;
  }
  const cut = one.slice(0, TITLE_CELL - 1);
  const atWord = cut.lastIndexOf(" ");
  return `${(atWord > TITLE_CELL / 2 ? cut.slice(0, atWord) : cut).trimEnd()}…`;
}

/**
 * The videos as the gate run's sheet, in plain text to paste: a Markdown table
 * with a column left empty for workarounds, which only the cook knows. No
 * links, not even one a title names, and no title longer than a cell: what is
 * pasted may end up somewhere public.
 */
export function videoTable(lines: readonly VideoLine[]): string {
  const rows = lines.map((line) =>
    [
      String(line.number),
      line.platform,
      titleCell(line.title),
      line.from || "—",
      line.reached,
      [line.changes, line.warning ?? ""].filter((part) => part !== "").join(". ") || "—",
      "",
    ].map((text, column) => (column === 2 ? text : cell(text))),
  );
  const head = [
    "#",
    "Platform",
    "Recipe",
    "Read from",
    "Reached review as",
    "Changes in review",
    "Workaround",
  ];
  return [head, head.map(() => "---"), ...rows].map((row) => `| ${row.join(" | ")} |`).join("\n");
}
