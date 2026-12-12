import { z } from "zod";
import { ImportCall, ImportJob, ImportJobKind, ImportJobStatus } from "./import-job";
import { Asset, Food, Label, Member, Organizer, Unit } from "./lists";
import { Id, Slug, Timestamp } from "./primitives";
import { Recipe, RecipeSummary } from "./recipe";
import { ImportReview } from "./review";
import { VIDEO_PLATFORMS } from "./url";

/** Body of `GET /api/v1/health`. */
export const HealthResponse = z.object({
  status: z.literal("ok"),
});
export type HealthResponse = z.infer<typeof HealthResponse>;

/** Body of `GET /api/v1/me`: who is signed in. */
export const MeResponse = z.object({
  member: Member,
});
export type MeResponse = z.infer<typeof MeResponse>;

/** One problem with one field, for showing an error beside that field. */
export const FieldIssue = z.object({
  path: z.array(z.union([z.string(), z.number()])),
  message: z.string(),
});
export type FieldIssue = z.infer<typeof FieldIssue>;

/** Body of every API error response. */
export const ErrorBody = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    issues: z.array(FieldIssue).optional(),
  }),
});
export type ErrorBody = z.infer<typeof ErrorBody>;

/**
 * Body of a 409 from saving a recipe that someone else saved first: the error,
 * and the recipe as it is now, so the editor can show what changed.
 */
export const ConflictBody = ErrorBody.extend({ current: Recipe });
export type ConflictBody = z.infer<typeof ConflictBody>;

/**
 * How the recipe list can be ordered. `match` is best match first, and means
 * something only while searching. `rating` is the household's average, best
 * first, and `lastMade` the latest day made; recipes with none come last.
 */
export const RecipeSort = z.enum(["match", "changed", "newest", "title", "rating", "lastMade"]);
export type RecipeSort = z.infer<typeof RecipeSort>;

/** The list loads this many recipes at a time. */
export const RECIPES_PER_PAGE = 30;

/** "a, b,,a" becomes ["a", "b"]. More than twenty of one kind of filter is not a real request. */
const commaList = z
  .string()
  .default("")
  .transform((value) =>
    [
      ...new Set(
        value
          .split(",")
          .map((item) => item.trim())
          .filter((item) => item !== ""),
      ),
    ].slice(0, 20),
  );

/**
 * Query of `GET /api/v1/recipes`, as it arrives: every value is text.
 *
 * Every filter given must match, together with the search. A category, tag or
 * tool is named by its slug and a food by its ID.
 */
export const RecipeListQuery = z.object({
  /** The search text as typed. */
  q: z
    .string()
    .default("")
    .transform((value) => value.trim().slice(0, 100)),
  category: z
    .string()
    .default("")
    .transform((value) => value.trim() || null),
  tags: commaList,
  tools: commaList,
  foods: commaList,
  /** Only the asking member's favourites: `1` or `true`. */
  favourites: z
    .string()
    .default("")
    .transform((value) => value === "1" || value === "true"),
  /** Only recipes the household rated, on average, at least this. */
  minRating: z.coerce.number().int().min(1).max(5).optional(),
  /** Left out, the list decides: best match while searching, otherwise last changed. */
  sort: RecipeSort.optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(RECIPES_PER_PAGE),
});
export type RecipeListQuery = z.infer<typeof RecipeListQuery>;

/** Body of `GET /api/v1/recipes`: one page of the list, and how many recipes there are in all. */
export const RecipeListResponse = z.object({
  items: z.array(RecipeSummary),
  page: z.int().min(1),
  perPage: z.int().min(1),
  /** How many recipes match the search and the filters. */
  total: z.int().min(0),
  /** How many recipes the household has in all. Zero is a household that has not added one yet. */
  libraryTotal: z.int().min(0),
});
export type RecipeListResponse = z.infer<typeof RecipeListResponse>;

// --- The household's lists: organizers, foods, units and labels ---

const useCount = z.int().min(0);

/** An organizer with the number of recipes that use it, for the pickers and the manage screens. */
export const OrganizerEntry = Organizer.extend({ recipeCount: useCount });
export type OrganizerEntry = z.infer<typeof OrganizerEntry>;
export const FoodEntry = Food.extend({ recipeCount: useCount });
export type FoodEntry = z.infer<typeof FoodEntry>;
export const UnitEntry = Unit.extend({ recipeCount: useCount });
export type UnitEntry = z.infer<typeof UnitEntry>;
export const LabelEntry = Label.extend({ foodCount: useCount });
export type LabelEntry = z.infer<typeof LabelEntry>;

export const OrganizerListResponse = z.object({ items: z.array(OrganizerEntry) });
export type OrganizerListResponse = z.infer<typeof OrganizerListResponse>;
export const FoodListResponse = z.object({ items: z.array(FoodEntry) });
export type FoodListResponse = z.infer<typeof FoodListResponse>;
export const UnitListResponse = z.object({ items: z.array(UnitEntry) });
export type UnitListResponse = z.infer<typeof UnitListResponse>;
export const LabelListResponse = z.object({ items: z.array(LabelEntry) });
export type LabelListResponse = z.infer<typeof LabelListResponse>;

/**
 * Body of a 409 `duplicate`: the name is already taken. `existingId` is the
 * entry that has it, so a picker can select that one.
 */
export const DuplicateBody = ErrorBody.extend({ existingId: Id });
export type DuplicateBody = z.infer<typeof DuplicateBody>;

/** Body of a 409 `in_use`: a food or unit that recipes use cannot be deleted. */
export const InUseBody = ErrorBody.extend({ recipeCount: z.int().min(1) });
export type InUseBody = z.infer<typeof InUseBody>;

/** Body of `GET /api/v1/imports`: the imports a person still has to wait for or deal with, newest first. */
export const ImportListResponse = z.object({ items: z.array(ImportJob) });
export type ImportListResponse = z.infer<typeof ImportListResponse>;

/**
 * Body of `GET /api/v1/imports/:id`: the import, its pictures, and the recipe
 * the household already has from the same link, if there is one. Review says
 * so; it does not stop the save.
 */
export const ImportDetail = ImportJob.extend({
  duplicate: z.object({ slug: Slug, title: z.string() }).nullable(),
  /** What the import brought with it: for a link, the page's picture. */
  assets: z.array(Asset),
  /** The model calls made for it so far, oldest first, failed ones included. */
  calls: z.array(ImportCall).default([]),
});
export type ImportDetail = z.infer<typeof ImportDetail>;

/** Query of `GET /api/v1/imports/link`: a link someone means to import. */
export const LinkCheckQuery = z.object({ url: z.url({ protocol: /^https?$/ }).max(2000) });
export type LinkCheckQuery = z.infer<typeof LinkCheckQuery>;

/**
 * Body of `GET /api/v1/imports/link`: what the household already has of a
 * link, said before it is imported (docs/phase-3-plan.md §4.1). `url` is the
 * link as it would be imported: a short link to a video followed to the video.
 * `recipe` is a recipe saved from it; `waiting` an import of it still in the list.
 */
export const LinkCheck = z.object({
  url: z.string(),
  recipe: z.object({ slug: Slug, title: z.string() }).nullable(),
  waiting: z.object({ id: Id, status: ImportJob.shape.status }).nullable(),
});
export type LinkCheck = z.infer<typeof LinkCheck>;

/**
 * One run of an import under one profile, as the report shows it: the cook's
 * own, or a comparison. `review` is how far the saved recipe is from the draft
 * that run made; null while a comparison is under way, when it failed, and for
 * an import saved before the record was kept.
 */
export const ImportRun = z.object({
  id: Id,
  /** The profile whose models wrote the draft. Null when no model did. */
  profile: z.string().nullable(),
  status: ImportJobStatus,
  review: ImportReview.nullable(),
  error: z.object({ code: z.string(), message: z.string() }).nullable(),
  /** What its model calls took, added up. */
  milliseconds: z.int().min(0),
  /** What its model calls cost, to the nearest Neuron: those whose cost is known. */
  neurons: z.int().min(0).default(0),
  /** Its calls whose cost is not known: no token counts, or a model with no price. */
  uncosted: z.int().min(0).default(0),
  /**
   * For a video: how long the fetcher's Container was up for it, at work and
   * then waiting to sleep. Zero when no Container was asked anything.
   */
  containerMs: z.int().min(0).default(0),
  /** What that time cost, in dollars, at most: past what Workers Paid includes each month. */
  containerDollars: z.number().min(0).default(0),
});
export type ImportRun = z.infer<typeof ImportRun>;

/**
 * What the report says of a video: its platform, and what its draft was
 * written from, in the order `videoSource()` gives the parts. Nothing is read
 * from a bookmark, so its list is empty. Never its link.
 */
export const ReportVideo = z.object({
  platform: z.enum(VIDEO_PLATFORMS).nullable(),
  from: z.array(z.enum(["post", "captions", "heard", "screen"])),
  bookmark: z.boolean(),
  /** Why a bookmark is only a link, in the sentence review gave the cook; null for a draft. */
  why: z.string().nullable().default(null),
});
export type ReportVideo = z.infer<typeof ReportVideo>;

/**
 * A video imported and not saved: still on its way, waiting in review, or
 * failed. The gate run counts these too, so the report lists them. Never its link.
 */
export const UnsavedVideo = z.object({
  id: Id,
  platform: z.enum(VIDEO_PLATFORMS).nullable(),
  status: ImportJobStatus,
  /** Set while it waits in review, as a saved one's is. */
  video: ReportVideo.nullable(),
  error: z.object({ code: z.string(), message: z.string() }).nullable(),
  at: Timestamp,
});
export type UnsavedVideo = z.infer<typeof UnsavedVideo>;

/** One saved import in the report, with every comparison run of it, oldest first. */
export const ReportCard = ImportRun.extend({
  kind: ImportJobKind,
  /** A photographed card's place in its sitting. */
  card: z.int().min(1).optional(),
  title: z.string(),
  /** The recipe it was saved as. Null when that recipe has since been deleted. */
  slug: Slug.nullable(),
  /** True when the import could not be read and the cook typed the recipe in. It has no review. */
  byHand: z.boolean().default(false),
  /** For a video: its platform and what it was read from. */
  video: ReportVideo.optional(),
  savedAt: Timestamp,
  comparisons: z.array(ImportRun),
});
export type ReportCard = z.infer<typeof ReportCard>;

/** Body of `GET /api/v1/imports/report`: saved imports, newest first, and how each was changed in review. */
export const ImportReport = z.object({
  cards: z.array(ReportCard),
  /** Videos imported and not saved, newest first: on their way, waiting in review, or failed. */
  unsavedVideos: z.array(UnsavedVideo).default([]),
  /**
   * The profiles the cards can be run again with. Empty where comparing is
   * not switched on, and for a member who is not the owner.
   */
  compareWith: z.array(z.string()),
});
export type ImportReport = z.infer<typeof ImportReport>;

/** Body of `POST /api/v1/imports/compare`: run the saved cards again under this profile. */
export const CompareRequest = z.object({ profile: z.string().trim().min(1).max(40) });
export type CompareRequest = z.infer<typeof CompareRequest>;

/** Its answer: how many runs were started, and how many cards were left for another press. */
export const CompareResponse = z.object({ started: z.int().min(0), waiting: z.int().min(0) });
export type CompareResponse = z.infer<typeof CompareResponse>;
