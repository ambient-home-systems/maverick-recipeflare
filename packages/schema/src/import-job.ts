import { z } from "zod";
import { DraftIssue, RecipeDraft } from "./draft";
import { Id, LIMITS, Timestamp } from "./primitives";
import { VIDEO_PLATFORMS } from "./url";

/** How much of a page a browser may send: enough for any recipe page, and no more. */
export const SENT_PAGE_LIMITS = { blocks: 40, blockLength: 400_000, totalLength: 600_000 } as const;

/**
 * Phase 1 implements `url`, Phase 2 `photo` and `text`, Phase 3 `video`. A
 * `video` job is made by `POST /imports` from a link that `videoLink()` says is
 * a video; the request is the same as for a page.
 */
export const ImportJobKind = z.enum(["url", "photo", "text", "video"]);
export type ImportJobKind = z.infer<typeof ImportJobKind>;

/**
 * `compared` is where a comparison ends: an import run again under another
 * profile, whose draft was measured against the saved recipe and is never
 * reviewed. Every other import ends `completed`, by a cook's save.
 */
export const ImportJobStatus = z.enum([
  "queued",
  "running",
  "needs_review",
  "completed",
  "compared",
  "failed",
  "cancelled",
]);
export type ImportJobStatus = z.infer<typeof ImportJobStatus>;

/**
 * How a draft was read: from what a page states in structured data, or by a
 * model. `hand` is a draft nobody read: the import failed, and the cook chose
 * to type the recipe in from what was sent, a card's photos or pasted text.
 * `link` is a bookmark: a video no recipe could be read from, kept as its
 * title, link and picture and nothing more (docs/phase-3-plan.md §4.3).
 */
export const ReadBy = z.enum(["structured-data", "ai", "hand", "link"]);
export type ReadBy = z.infer<typeof ReadBy>;

/** What an importer hands to the review screen. */
export const ImportResult = z.object({
  draft: RecipeDraft,
  issues: z.array(DraftIssue),
  /** The text the draft was made from, to check it against. Null for a link read from structured data. */
  sourceText: z.string().nullable().default(null),
  readBy: ReadBy.default("structured-data"),
  /**
   * The websites a video's post text names, for review to offer as imports of
   * their own (`namedSites()`). Empty for every other import.
   */
  namedSites: z.array(z.string().max(LIMITS.urlLength)).max(3).default([]),
  /** Why the draft is only what it is: for a bookmark, why no recipe could be read from the video. */
  note: z.string().max(500).nullable().default(null),
});
export type ImportResult = z.infer<typeof ImportResult>;

export const ImportJob = z.object({
  id: Id,
  kind: ImportJobKind,
  status: ImportJobStatus,
  stage: z.string().nullable(),
  sourceUrl: z.string().nullable(),
  result: ImportResult.nullable(),
  error: z.object({ code: z.string(), message: z.string() }).nullable(),
  attempts: z.int().min(0),
  /** The recipe this import became, once the cook saved it. */
  recipeId: Id.nullable(),
  /**
   * For a photographed card: its place in the sitting it was photographed in,
   * counted from one, so that the list can say which paper card it is.
   */
  card: z.int().min(1).optional(),
  /** For a video: the platform it is on, for the list's words. */
  platform: z.enum(VIDEO_PLATFORMS).optional(),
  createdAt: Timestamp,
  updatedAt: Timestamp,
  finishedAt: Timestamp.nullable(),
});
export type ImportJob = z.infer<typeof ImportJob>;

/**
 * One call an import made to a model: what it was for, who was asked, how long
 * it took and how much was read and written. Nothing of what was asked or
 * answered. It is how a slow or failed import is explained afterwards.
 */
export const ImportCall = z.object({
  /** The AI task: `read`, `build` and so on. */
  task: z.string(),
  model: z.string(),
  milliseconds: z.int().min(0),
  inputTokens: z.int().min(0).nullable(),
  outputTokens: z.int().min(0).nullable(),
  /** How many of the tokens written were the model reasoning before it answered, when it says. */
  reasoningTokens: z.int().min(0).nullable().default(null),
  /** For a call that listened to audio: how many seconds of it. */
  audioSeconds: z.number().min(0).nullable().default(null),
  /** How many times the model was asked before its answer fitted. Nought for a call that gave none. */
  tries: z.int().min(0),
  /** Why the call gave no answer, in the service's own words; null for one that did. */
  failed: z.string().nullable(),
  at: Timestamp,
});
export type ImportCall = z.infer<typeof ImportCall>;

/**
 * A recipe page as the cook's own browser read it: the page's address, what
 * the site calls itself, and its JSON-LD blocks, as text. The "Send to
 * Recipeflare" bookmark gathers this from the page the browser is showing.
 * When the page has no such block that mentions a recipe, the bookmark sends
 * the page's words instead, for a model to copy the recipe out of.
 */
export const SentPage = z.object({
  url: z.url({ protocol: /^https?$/ }).max(2000),
  siteName: z.string().max(200).nullable().default(null),
  blocks: z.array(z.string().max(SENT_PAGE_LIMITS.blockLength)).max(SENT_PAGE_LIMITS.blocks),
  text: z.string().max(LIMITS.pastedText).nullable().default(null),
});
export type SentPage = z.infer<typeof SentPage>;

/**
 * Body of `POST /imports` for a link. With `page`, the page has already been
 * read by the cook's browser and is not fetched again.
 */
export const UrlImportRequest = z.object({
  kind: z.literal("url"),
  url: z.url({ protocol: /^https?$/ }).max(2000),
  page: SentPage.pick({ siteName: true, blocks: true, text: true }).optional(),
});
export type UrlImportRequest = z.infer<typeof UrlImportRequest>;

/** Punctuation that ends a sentence around a link, not the link: "see https://x.com/a)." */
const AFTER_A_LINK = /[).,;:!?'"’”»\]]+$/;

/**
 * The first `http` or `https` address in some text that the app can import,
 * with the punctuation a sentence puts after it left off. Null when there is
 * none. Used for a link shared from another app and a link sent by email,
 * where the link comes among words of their own.
 */
export function firstLink(text: string): string | null {
  for (const found of text.matchAll(/https?:\/\/[^\s<>"]+/gi)) {
    const request = UrlImportRequest.safeParse({
      kind: "url",
      url: found[0].replace(AFTER_A_LINK, ""),
    });
    if (request.success) {
      return request.data.url;
    }
  }
  return null;
}

/** Body of `POST /imports` for text pasted in: a recipe copied from anywhere, to be made into a draft. */
export const TextImportRequest = z.object({
  kind: z.literal("text"),
  text: z.string().trim().min(1).max(LIMITS.pastedText),
});
export type TextImportRequest = z.infer<typeof TextImportRequest>;

/**
 * Body of `POST /imports` for one photographed card: its sides, front first,
 * each a picture already uploaded with `POST /assets`.
 */
export const PhotoImportRequest = z.object({
  kind: z.literal("photo"),
  photos: z.array(Id).min(1).max(LIMITS.cardPhotos),
  /** The card's place in its sitting, counted from one. */
  card: z.int().min(1).max(999).optional(),
});
export type PhotoImportRequest = z.infer<typeof PhotoImportRequest>;

/** Body of `POST /imports`. */
export const ImportRequest = z.discriminatedUnion("kind", [
  UrlImportRequest,
  TextImportRequest,
  PhotoImportRequest,
]);
export type ImportRequest = z.infer<typeof ImportRequest>;
