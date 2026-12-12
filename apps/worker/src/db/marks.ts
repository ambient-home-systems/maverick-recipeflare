import type { Recipe } from "@recipeflare/schema";
import { type SQL, sql } from "drizzle-orm";

/**
 * What the household did with a recipe, beside the recipe itself: the asking
 * member's favourite and rating, the household's ratings, and the last day it
 * was made. Read with the recipe, as columns of one select, and never written
 * by a save.
 *
 * `recipeId` is the SQL for the recipe's ID: a column such as `r.id`, or a
 * bound value. A null member (a comparison run by the queue) has no marks of
 * its own.
 */
export function marksColumns(recipeId: SQL, memberId: string | null): SQL {
  const member = memberId ?? "";
  return sql`COALESCE((SELECT m.favourite FROM member_recipes AS m
                       WHERE m.recipe_id = ${recipeId} AND m.member_id = ${member}), 0) AS mark_favourite,
             (SELECT m.rating FROM member_recipes AS m
              WHERE m.recipe_id = ${recipeId} AND m.member_id = ${member}) AS mark_rating,
             ${averageRating(recipeId)} AS mark_average,
             (SELECT COUNT(m.rating) FROM member_recipes AS m
              WHERE m.recipe_id = ${recipeId}) AS mark_count,
             ${lastMade(recipeId)} AS mark_last_made`;
}

/** The household's average rating of a recipe: null when nobody rated it. */
export function averageRating(recipeId: SQL): SQL {
  return sql`(SELECT AVG(m.rating) FROM member_recipes AS m
              WHERE m.recipe_id = ${recipeId} AND m.rating IS NOT NULL)`;
}

/** The last day a recipe was made: null when it never was. */
export function lastMade(recipeId: SQL): SQL {
  return sql`(SELECT MAX(d.made_on) FROM made_it AS d WHERE d.recipe_id = ${recipeId})`;
}

/** The columns `marksColumns()` selects, as a row has them. */
export type MarkRow = {
  mark_favourite: number;
  mark_rating: number | null;
  mark_average: number | null;
  mark_count: number;
  mark_last_made: string | null;
};

/** The marks of one row, as the API gives them. An average is kept to one decimal place. */
export function marksOf(row: MarkRow): Pick<Recipe, "mine" | "ratings" | "lastMade"> {
  return {
    mine: { favourite: Boolean(row.mark_favourite), rating: row.mark_rating },
    ratings: {
      average: row.mark_average === null ? null : Math.round(row.mark_average * 10) / 10,
      count: row.mark_count,
    },
    lastMade: row.mark_last_made,
  };
}
