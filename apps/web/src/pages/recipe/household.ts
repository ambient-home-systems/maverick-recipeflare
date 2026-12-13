import type { Asset, MadeIt, RecipeComment } from "@recipeflare/schema";

/**
 * What the household keeps beside a recipe (Phase 5): the asking member's
 * favorite and rating, the made-it timeline and the comments. The recipe
 * view is handed these with the handlers that change them; an action is
 * offered only when its handler is given.
 */

/** How a change went. A refusal says why, in words the screen shows as they are. */
export type Outcome = { ok: true } | { ok: false; message: string };

/** A photo of the dish on an entry being written: the one it has, or one chosen on the device. */
export type DraftPhoto = { kind: "kept"; asset: Asset } | { kind: "new"; file: File; url: string };

/** An entry of the timeline as the sheet hands it over. */
export type MadeItDraft = { madeOn: string; note: string; photo: DraftPhoto | null };

export type RecipeHousehold = {
  /**
   * Who is looking, and whether they are the owner, who may delete anyone's
   * entry or comment. Needed with the timeline and the comments.
   */
  me?: { id: string; owner: boolean };
  /** The cook's own day, `YYYY-MM-DD`: what a new entry is dated, and what "Today" means. */
  today: string;
  /** Newest first. Null while it loads; left out, the timeline is not shown. */
  timeline?: MadeIt[] | null;
  /** Oldest first. Null while they load; left out, the comments are not shown. */
  comments?: RecipeComment[] | null;
  onFavorite?: (favorite: boolean) => Promise<Outcome>;
  onRate?: (rating: number | null) => Promise<Outcome>;
  onAddMade?: (draft: MadeItDraft) => Promise<Outcome>;
  onChangeMade?: (entry: MadeIt, draft: MadeItDraft) => Promise<Outcome>;
  onDeleteMade?: (entry: MadeIt) => Promise<Outcome>;
  onAddComment?: (text: string) => Promise<Outcome>;
  onChangeComment?: (comment: RecipeComment, text: string) => Promise<Outcome>;
  onDeleteComment?: (comment: RecipeComment) => Promise<Outcome>;
};

/** The device's own day, `YYYY-MM-DD`, in the cook's time zone. */
export function localDay(now = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const dayNumber = (day: string) =>
  Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10));

/**
 * A day as the household reads it, in American style: "Today", "Yesterday",
 * "Dec 7", or "Dec 7, 2025" for a day in another year. `day` is
 * `YYYY-MM-DD`, or the start of a timestamp.
 */
export function formatDay(day: string, today: string): string {
  const days = Math.round((dayNumber(today) - dayNumber(day.slice(0, 10))) / 86_400_000);
  if (days === 0) {
    return "Today";
  }
  if (days === 1) {
    return "Yesterday";
  }
  const date = `${MONTHS[+day.slice(5, 7) - 1]} ${+day.slice(8, 10)}`;
  return day.slice(0, 4) === today.slice(0, 4) ? date : `${date}, ${day.slice(0, 4)}`;
}

/** A day inside a sentence: "Last used today", "Last used Dec 7". Only the words are lowercased. */
export function dayInSentence(day: string, today: string): string {
  const said = formatDay(day, today);
  return said === "Today" || said === "Yesterday" ? said.toLowerCase() : said;
}

/** The household's average as words: "4.5 from 2 ratings". */
export function averageWords(average: number, count: number): string {
  return `${average.toFixed(1).replace(/\.0$/, "")} from ${count} ${count === 1 ? "rating" : "ratings"}`;
}
