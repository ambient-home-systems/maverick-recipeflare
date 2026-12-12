import { z } from "zod";
import { RecipeSort } from "./api";
import { Asset, OrganizerRef } from "./lists";
import { Id, IsoDay, LIMITS, Name, Slug, Timestamp } from "./primitives";
import { Rating, RecipeMine, RecipeRatings } from "./recipe";

/**
 * What a household keeps beside its recipes (Phase 5): each member's
 * favourites and ratings, cookbooks, comments and the made-it timeline.
 */

/** A member as another member sees them: a name, never an email. */
export const MemberName = z.object({ id: Id, displayName: z.string() });
export type MemberName = z.infer<typeof MemberName>;

// --- Favourites and ratings ---

/** Body of `PUT /recipes/{id}/mine`: either, or both. A null rating takes the member's away. */
export const MineInput = z
  .object({
    favourite: z.boolean().optional(),
    rating: Rating.nullable().optional(),
  })
  .refine((input) => input.favourite !== undefined || input.rating !== undefined, {
    message: "Say whether it is a favourite, or its rating",
  });
export type MineInput = z.infer<typeof MineInput>;

/** Answer of `PUT /recipes/{id}/mine`: the member's marks and the household's ratings as they now are. */
export const MineResponse = z.object({ mine: RecipeMine, ratings: RecipeRatings });
export type MineResponse = z.infer<typeof MineResponse>;

// --- Comments ---

export const CommentInput = z.object({
  text: z.string().trim().min(1).max(LIMITS.commentLength),
});
export type CommentInput = z.infer<typeof CommentInput>;

export const RecipeComment = z.object({
  id: Id,
  recipeId: Id,
  member: MemberName,
  text: z.string(),
  createdAt: Timestamp,
  updatedAt: Timestamp,
});
export type RecipeComment = z.infer<typeof RecipeComment>;

/** Oldest first, as a conversation reads. */
export const CommentListResponse = z.object({ items: z.array(RecipeComment) });
export type CommentListResponse = z.infer<typeof CommentListResponse>;

// --- Made it ---

/**
 * Body of `POST /recipes/{id}/made` and `PUT /made/{id}`. The photo is an
 * upload with the role `made` (`POST /assets`), named here to attach it; left
 * out, or null, the entry has none, and a photo it had is deleted.
 */
export const MadeItInput = z.object({
  madeOn: IsoDay,
  note: z.string().trim().max(LIMITS.madeNoteLength).default(""),
  photoId: Id.nullable().default(null),
});
export type MadeItInput = z.infer<typeof MadeItInput>;

export const MadeIt = z.object({
  id: Id,
  recipeId: Id,
  member: MemberName,
  madeOn: IsoDay,
  note: z.string(),
  photo: Asset.nullable(),
  createdAt: Timestamp,
  updatedAt: Timestamp,
});
export type MadeIt = z.infer<typeof MadeIt>;

/** Newest first. */
export const MadeItListResponse = z.object({ items: z.array(MadeIt) });
export type MadeItListResponse = z.infer<typeof MadeItListResponse>;

// --- Cookbooks ---

const ids = z
  .array(Id)
  .max(LIMITS.cookbookFilters)
  .default([])
  .transform((values) => [...new Set(values)]);

/**
 * The search a cookbook keeps, as a save sends it: what the list shows,
 * with organizers and foods by ID. `favourites` means the favourites of
 * whoever opens the cookbook.
 */
export const CookbookSearchInput = z.object({
  q: z.string().trim().max(100).default(""),
  categoryId: Id.nullable().default(null),
  tagIds: ids,
  toolIds: ids,
  foodIds: ids,
  favourites: z.boolean().default(false),
  minRating: Rating.nullable().default(null),
  sort: RecipeSort.nullable().default(null),
});
export type CookbookSearchInput = z.infer<typeof CookbookSearchInput>;

/** Body of `POST /cookbooks`. New cookbooks go at the end. */
export const CookbookInput = z.object({ name: Name, search: CookbookSearchInput });
export type CookbookInput = z.infer<typeof CookbookInput>;

/** Body of `PUT /cookbooks/{id}`. `position` is where it goes among the cookbooks, from nought. */
export const CookbookUpdate = CookbookInput.extend({ position: z.int().min(0) });
export type CookbookUpdate = z.infer<typeof CookbookUpdate>;

/** A food as a cookbook names it. */
const FoodName = z.object({ id: Id, name: z.string() });

/** The search a cookbook shows, as it stands: the organizers and foods it names that still exist. */
export const CookbookSearch = z.object({
  q: z.string(),
  category: OrganizerRef.nullable(),
  tags: z.array(OrganizerRef),
  tools: z.array(OrganizerRef),
  foods: z.array(FoodName),
  favourites: z.boolean(),
  minRating: Rating.nullable(),
  sort: RecipeSort.nullable(),
});
export type CookbookSearch = z.infer<typeof CookbookSearch>;

export const Cookbook = z.object({
  id: Id,
  name: z.string(),
  slug: Slug,
  position: z.int().min(0),
  search: CookbookSearch,
  /**
   * The names of what its search named and has since been deleted. The rest
   * of the search stands, and the cookbook says what it lost.
   */
  lost: z.array(z.string()),
  createdAt: Timestamp,
  updatedAt: Timestamp,
});
export type Cookbook = z.infer<typeof Cookbook>;

/** In their order. */
export const CookbookListResponse = z.object({ items: z.array(Cookbook) });
export type CookbookListResponse = z.infer<typeof CookbookListResponse>;
