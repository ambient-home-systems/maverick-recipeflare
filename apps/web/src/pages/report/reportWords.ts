import {
  DOLLARS_PER_NEURON,
  type ImportReview,
  type ImportRun,
  isMinorFixes,
  type ReportCard,
  type ReviewCount,
  reviewChanges,
} from "@recipeflare/schema";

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
