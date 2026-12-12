import { env } from "cloudflare:workers";
import { Cookbook, CookbookListResponse, Recipe } from "@recipeflare/schema";
import { fixtureMember } from "@recipeflare/schema/fixtures";
import { beforeAll, describe, expect, it } from "vitest";
import { seedLists, signedIn } from "./helpers";

/**
 * The migrations that renamed what was stored with British spelling. This
 * file's database has every migration applied; a row in the old shape is put
 * back by hand and the migration's own statements are run over it again.
 */

const db = env.DB;
const owner = signedIn(env, fixtureMember.email ?? "");

/** The statements of the migration that renamed stored values, less its first, which adds a column. */
const renames = () => {
  const migration = env.TEST_MIGRATIONS.find((entry) =>
    entry.name.includes("american_spelling_stored"),
  );
  if (!migration) {
    throw new Error("the migration is not among the migrations");
  }
  return migration.queries.slice(1);
};

beforeAll(async () => {
  await seedLists(db);
});

describe("stored names in American spelling", () => {
  it("leaves the code still live able to read a favorite by its old name", async () => {
    const response = await owner.post("/recipes", { title: "Spelled Dish" });
    const dish = Recipe.parse(await response.json());
    expect((await owner.put(`/recipes/${dish.id}/mine`, { favorite: true })).status).toBe(200);

    const row = await db
      .prepare("SELECT favorite, favourite FROM member_recipes WHERE recipe_id = ?")
      .bind(dish.id)
      .first<{ favorite: number; favourite: number }>();
    expect(row).toEqual({ favorite: 1, favourite: 1 });
  });

  it("moves a cookbook's search for favorites to the new key", async () => {
    const made = await owner.post("/cookbooks", { name: "Loved", search: { favorites: true } });
    expect(made.status).toBe(201);
    const book = Cookbook.parse(await made.json());
    // As the earlier code kept it.
    await db
      .prepare(
        `UPDATE cookbooks SET search = json_remove(json_set(search, '$.favourites', json('true')), '$.favorites')
         WHERE id = ?`,
      )
      .bind(book.id)
      .run();

    for (const query of renames()) {
      await db.prepare(query).run();
    }

    const kept = await db
      .prepare("SELECT search FROM cookbooks WHERE id = ?")
      .bind(book.id)
      .first<{ search: string }>();
    const search = JSON.parse(kept?.search ?? "{}");
    expect(search.favorites).toBe(true);
    expect("favourites" in search).toBe(false);
    const books = CookbookListResponse.parse(await (await owner.get("/cookbooks")).json()).items;
    expect(books.find((entry) => entry.id === book.id)?.search.favorites).toBe(true);
  });

  it("renames an import's canceled status", async () => {
    const id = "00000000-0000-7000-8000-990000000001";
    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO import_jobs (id, kind, status, input, created_by, created_at, updated_at)
         SELECT ?, 'text', 'cancelled', '{}', id, ?, ? FROM members LIMIT 1`,
      )
      .bind(id, now, now)
      .run();

    for (const query of renames()) {
      await db.prepare(query).run();
    }

    const row = await db
      .prepare("SELECT status FROM import_jobs WHERE id = ?")
      .bind(id)
      .first<{ status: string }>();
    expect(row?.status).toBe("canceled");
  });
});
