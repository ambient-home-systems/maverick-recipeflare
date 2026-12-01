import { env } from "cloudflare:workers";
import { FoodListResponse, ingredientParser, UnitListResponse } from "@recipeflare/schema";
import { fixtureMember } from "@recipeflare/schema/fixtures";
import { beforeAll, describe, expect, it } from "vitest";
import { signedIn } from "./helpers";

/**
 * The foods every install starts with: common spices and seasonings, and dairy
 * and eggs. This file's database has only what the migrations put there, as a
 * new household's does. The lines are of the kind a recipe card writes.
 */

const db = env.DB;
const api = signedIn(env, fixtureMember.email ?? "");

const seed = () => {
  const migration = env.TEST_MIGRATIONS.find((entry) => entry.name.includes("seed_common_foods"));
  if (!migration) {
    throw new Error("the seed migration is not among the migrations");
  }
  return migration.queries;
};
const foodNames = async () =>
  (await db.prepare("SELECT name FROM foods ORDER BY name").all<{ name: string }>()).results.map(
    (row) => row.name,
  );

describe("the foods a household starts with", () => {
  let parse: ReturnType<typeof ingredientParser>;
  let nameOf: (id: string | null | undefined) => string | null;
  let unitOf: (id: string | null | undefined) => string | null;

  beforeAll(async () => {
    const foods = FoodListResponse.parse(await (await api.get("/foods")).json()).items;
    const units = UnitListResponse.parse(await (await api.get("/units")).json()).items;
    parse = ingredientParser({ foods, units });
    nameOf = (id) => foods.find((food) => food.id === id)?.name ?? null;
    unitOf = (id) => units.find((unit) => unit.id === id)?.name ?? null;
  });

  it("are there on a new install, each under its label", async () => {
    const byLabel = await db
      .prepare(
        `SELECT l.name AS label, COUNT(*) AS foods FROM foods f
         JOIN labels l ON l.id = f.label_id GROUP BY l.name ORDER BY l.name`,
      )
      .all<{ label: string; foods: number }>();

    expect(byLabel.results).toEqual([
      { label: "Dairy and eggs", foods: 35 },
      { label: "Spices and seasonings", foods: 56 },
    ]);
    // None was left without a label, and each name is its own key.
    const loose = await db
      .prepare("SELECT COUNT(*) AS n FROM foods WHERE label_id IS NULL OR name_key <> lower(name)")
      .first<{ n: number }>();
    expect(loose?.n).toBe(0);
  });

  it("are accepted by the API as the foods they are", async () => {
    const response = await api.get("/foods");

    expect(response.status).toBe(200);
    const foods = FoodListResponse.parse(await response.json()).items;
    expect(foods.find((food) => food.name === "egg")).toMatchObject({ pluralName: "eggs" });
    expect(foods.find((food) => food.name === "margarine")?.aliases).toContain("oleo");
  });

  it.each([
    // However a card writes salt and pepper, it is the one food.
    ["Salt & pepper to taste", null, null, "salt and pepper"],
    ["salt and pepper", null, null, "salt and pepper"],
    ["Salt and Pepper", null, null, "salt and pepper"],
    ["S & P", null, null, "salt and pepper"],
    ["1/2 t. salt", 0.5, "teaspoon", "salt"],
    ["1/4 tsp. pepper", 0.25, "teaspoon", "black pepper"],
    ["1 t. cinnamon", 1, "teaspoon", "ground cinnamon"],
    ["1/2 tsp ground cinnamon", 0.5, "teaspoon", "ground cinnamon"],
    ["1 tsp. vanilla", 1, "teaspoon", "vanilla extract"],
    ["1 T. dry mustard", 1, "tablespoon", "ground mustard"],
    ["2 bay leaves", 2, null, "bay leaf"],
    ["1/2 c. oleo", 0.5, "cup", "margarine"],
    ["1 stick butter", 1, "stick", "butter"],
    ["2 eggs", 2, null, "egg"],
    ["3 egg whites", 3, null, "egg white"],
    ["1 c. sour cream", 1, "cup", "sour cream"],
    ["1 can sweetened condensed milk", 1, "can", "sweetened condensed milk"],
    ["1 cup half and half", 1, "cup", "half-and-half"],
    ["2 c. milk", 2, "cup", "milk"],
  ])("reads %j as one of them", (line, quantity, unit, food) => {
    const read = parse(line);

    expect(nameOf(read?.foodId)).toBe(food);
    expect(read?.quantity ?? null).toBe(quantity);
    expect(unitOf(read?.unitId)).toBe(unit);
  });

  it.each([
    // A wider or a narrower thing is not the same thing.
    ["1 green pepper, chopped", "black pepper"],
    ["2 T. fresh basil", "dried basil"],
    ["1 c. peanut butter", "butter"],
    ["1 c. buttermilk biscuit mix", "buttermilk"],
    ["1 t. fresh ginger, grated", "ground ginger"],
    ["2 c. cream of mushroom soup", "cream"],
  ])("does not take %j for %s", (line, food) => {
    expect(nameOf(parse(line)?.foodId)).not.toBe(food);
  });
});

describe("a household that already has foods of its own", () => {
  /** Empties the foods, puts the household's own in, and applies the seed again. */
  async function seedOver(own: { name: string; plural?: string; aliases?: string[] }[]) {
    await db.batch([db.prepare("DELETE FROM foods"), db.prepare("DELETE FROM labels")]);
    for (const [index, food] of own.entries()) {
      await db
        .prepare(
          `INSERT INTO foods (id, name, name_key, plural_name, aliases, created_at, updated_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)`,
        )
        .bind(
          `00000000-0000-7000-8000-0900000000${String(index + 10)}`,
          food.name,
          food.name.toLowerCase(),
          food.plural ?? null,
          JSON.stringify(food.aliases ?? []),
          "2026-11-25T00:00:00.000Z",
        )
        .run();
    }
    await db.batch(seed().map((query) => db.prepare(query)));
  }

  it("keeps its own food and does not add the built-in one of the same name", async () => {
    await seedOver([{ name: "Salt" }, { name: "Butter", aliases: ["oleo"] }]);

    const names = await foodNames();

    expect(names.filter((name) => name.toLowerCase() === "salt")).toEqual(["Salt"]);
    expect(names).toContain("Butter");
    // "oleo" is theirs for butter, so the built-in margarine, which claims it, stays out.
    expect(names).not.toContain("margarine");
    // What does not meet anything of theirs is added.
    expect(names).toContain("kosher salt");
    expect(names).toContain("unsalted butter");
  });

  it("does not add a built-in food whose other spelling or plural they already use", async () => {
    await seedOver([
      // Theirs under the spelling the built-in one has as an alias.
      { name: "salt & pepper" },
      // Theirs under the built-in one's plural.
      { name: "eggs" },
      // Theirs with the built-in one's name as its plural.
      { name: "clove", plural: "ground cloves" },
    ]);

    const names = await foodNames();

    expect(names).toContain("salt & pepper");
    expect(names).not.toContain("salt and pepper");
    expect(names).toContain("eggs");
    expect(names).not.toContain("egg");
    expect(names).not.toContain("ground cloves");
  });

  it("uses their label of the same name, and makes no second one", async () => {
    await db.batch([db.prepare("DELETE FROM foods"), db.prepare("DELETE FROM labels")]);
    await db
      .prepare(
        `INSERT INTO labels (id, name, name_key, sort_order, created_at, updated_at)
         VALUES ('00000000-0000-7000-8000-090000000001', 'Dairy and Eggs', 'dairy and eggs', 4, ?1, ?1)`,
      )
      .bind("2026-11-25T00:00:00.000Z")
      .run();

    await db.batch(seed().map((query) => db.prepare(query)));

    const labels = await db
      .prepare("SELECT id, name, sort_order FROM labels ORDER BY sort_order")
      .all<{ id: string; name: string; sort_order: number }>();
    expect(labels.results.map((label) => label.name)).toEqual([
      "Dairy and Eggs",
      "Spices and seasonings",
    ]);
    // The new label comes after theirs.
    expect(labels.results[1]?.sort_order).toBe(5);
    const milk = await db
      .prepare("SELECT label_id FROM foods WHERE name_key = 'milk'")
      .first<{ label_id: string }>();
    expect(milk?.label_id).toBe("00000000-0000-7000-8000-090000000001");
  });

  it("changes nothing when it is applied a second time", async () => {
    await seedOver([]);
    const before = await foodNames();

    await db.batch(seed().map((query) => db.prepare(query)));

    expect(await foodNames()).toEqual(before);
    expect(before).toHaveLength(91);
  });
});
