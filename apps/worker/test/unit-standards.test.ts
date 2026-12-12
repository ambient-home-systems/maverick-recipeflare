import { env } from "cloudflare:workers";
import { MEASURES, UnitEntry, UnitListResponse } from "@recipeflare/schema";
import { fixtureMember } from "@recipeflare/schema/fixtures";
import { describe, expect, it } from "vitest";
import { signedIn } from "./helpers";

/**
 * The measures each unit a new install starts with belongs to, and how much
 * one of it is (Phase 5 plan, §5.1). This file's database has only what the
 * migrations put there, as a new household's does.
 */

const db = env.DB;
const api = signedIn(env, fixtureMember.email ?? "");

const seed = () => {
  const migration = env.TEST_MIGRATIONS.find((entry) => entry.name.includes("seed_unit_standards"));
  if (!migration) {
    throw new Error("the seed migration is not among the migrations");
  }
  return migration.queries;
};
const units = async () => UnitListResponse.parse(await (await api.get("/units")).json()).items;
const named = async (name: string) => {
  const unit = (await units()).find((entry) => entry.name === name);
  if (!unit) {
    throw new Error(`no unit "${name}"`);
  }
  return unit;
};
const standard = (unit: UnitEntry) => [unit.system, unit.standardQuantity, unit.standardUnit];

describe("the units a household starts with", () => {
  it("each have their measures and how much one of them is", async () => {
    expect(standard(await named("teaspoon"))).toEqual(["us", MEASURES.teaspoon, "ml"]);
    expect(standard(await named("cup"))).toEqual(["us", MEASURES.cup, "ml"]);
    expect(standard(await named("gallon"))).toEqual(["us", MEASURES.gallon, "ml"]);
    expect(standard(await named("pound"))).toEqual(["us", MEASURES.pound, "g"]);
    expect(standard(await named("liter"))).toEqual(["metric", 1000, "ml"]);
    expect(standard(await named("gram"))).toEqual(["metric", 1, "g"]);
    // A unit that is no amount of anything stays without one, and is shown as written.
    for (const name of ["pinch", "can", "clove", "stick"]) {
      expect(standard(await named(name)), name).toEqual([null, null, null]);
    }
  });

  it("are filled in again only where the household left them empty", async () => {
    const cup = await named("cup");
    const ounce = await named("ounce");
    const liter = await named("liter");
    // The household set its cup to 250 ml, metric; emptied the ounce; gave the liter a system only.
    await db.batch([
      db
        .prepare(
          "UPDATE units SET system = 'metric', standard_quantity = 250, standard_unit = 'ml' WHERE id = ?",
        )
        .bind(cup.id),
      db
        .prepare(
          "UPDATE units SET system = NULL, standard_quantity = NULL, standard_unit = NULL WHERE id = ?",
        )
        .bind(ounce.id),
      db
        .prepare(
          "UPDATE units SET system = 'us', standard_quantity = NULL, standard_unit = NULL WHERE id = ?",
        )
        .bind(liter.id),
    ]);
    const mug = UnitEntry.parse(await (await api.post("/units", { name: "mug" })).json());

    for (const query of seed()) {
      await db.prepare(query).run();
    }

    expect(standard(await named("cup"))).toEqual(["metric", 250, "ml"]);
    expect(standard(await named("ounce"))).toEqual(["us", MEASURES.ounce, "g"]);
    expect(standard(await named("liter"))).toEqual(["us", 1000, "ml"]);
    expect(standard(await named("mug"))).toEqual([null, null, null]);
    expect((await named("mug")).id).toBe(mug.id);
  });
});

describe("a unit's measures through the API", () => {
  it("are set and kept by a save", async () => {
    const made = UnitEntry.parse(
      await (
        await api.post("/units", {
          name: "bowl",
          system: null,
          standardQuantity: 500,
          standardUnit: "ml",
        })
      ).json(),
    );
    expect(standard(made)).toEqual([null, 500, "ml"]);

    const changed = await api.put(`/units/${made.id}`, {
      name: "bowl",
      system: "metric",
      standardQuantity: 450,
      standardUnit: "ml",
    });
    expect(standard(UnitEntry.parse(await changed.json()))).toEqual(["metric", 450, "ml"]);
  });

  it("refuses a standard counted in anything but milliliters or grams, and an unknown system", async () => {
    for (const body of [
      { name: "jug", standardQuantity: 2, standardUnit: "pints" },
      { name: "jug", system: "imperial" },
    ]) {
      expect((await api.post("/units", body)).status).toBe(400);
    }
  });
});
