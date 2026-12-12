import { describe, expect, it } from "vitest";
import {
  convertLine,
  otherScale,
  showInUnits,
  standardsOf,
  stepInUnits,
  stepTemperatures,
  type UnitSystem,
} from "./convert";
import { fixtureFoods, fixtureUnits } from "./fixtures";
import { formatIngredient } from "./format";
import { ingredientParser } from "./parse-ingredient";

const parse = ingredientParser({ units: fixtureUnits, foods: fixtureFoods });
const standardOf = standardsOf(fixtureUnits);

/** A line as the household's parser reads it, in the shape a recipe holds. */
function lineOf(text: string) {
  const parsed = parse(text);
  const unit = fixtureUnits.find((entry) => entry.id === parsed?.unitId) ?? null;
  const food = fixtureFoods.find((entry) => entry.id === parsed?.foodId) ?? null;
  return {
    originalText: text,
    quantity: parsed?.quantity ?? null,
    unit,
    food: food ? { id: food.id, name: food.name, pluralName: food.pluralName } : null,
    note: parsed?.note ?? "",
  };
}

/** How the line reads in those measures, at that scale. */
function shown(text: string, to: UnitSystem, scale = 1): string {
  const result = showInUnits(lineOf(text), to, { scale, standardOf });
  return formatIngredient(result.line, { scale: result.scale });
}

describe("lines converted", () => {
  it.each([
    // Volume, US to metric: milliliters to 5 above 20, liters from a thousand.
    ["1 cup milk", "235 ml milk"],
    ["2 cups flour", "475 ml all-purpose flour"],
    ["½ cup sugar", "120 ml sugar"],
    ["1 tbsp olive oil", "15 ml olive oil"],
    ["1 tsp salt", "5 ml salt"],
    ["½ tsp salt", "2.5 ml salt"],
    ["5 cups milk", "1.2 liters milk"],
    // Weight, US to metric: grams to 5 above 20, kilograms from a thousand.
    ["1 lb butter", "455 g butter"],
    ["8 oz butter", "225 g butter"],
    ["3 lb flour", "1.35 kg all-purpose flour"],
  ])("%s, in metric, is %s", (line, expected) => {
    expect(shown(line, "metric")).toBe(expected);
  });

  it.each([
    // Volume, metric to US: cups to a quarter, spoons to a half.
    ["250 ml milk", "1 cup milk"],
    ["500 ml milk", "2 cups milk"],
    ["125 ml milk", "½ cup milk"],
    ["15 ml olive oil", "1 tbsp olive oil"],
    ["5 ml salt", "1 tsp salt"],
    // A quarter cup out by more than a tenth: spoons say it better.
    ["70 ml olive oil", "4½ tbsp olive oil"],
    ["2 ml salt", "½ tsp salt"],
    // Weight, metric to US: ounces to a half, pounds to a quarter from two.
    ["100 g butter", "3½ oz butter"],
    ["225 g butter", "8 oz butter"],
    ["1000 g flour", "2¼ lb all-purpose flour"],
  ])("%s, in US measures, is %s", (line, expected) => {
    expect(shown(line, "us")).toBe(expected);
  });

  it("converts after scaling, so a doubled cup is a doubled amount", () => {
    expect(shown("1 cup milk", "metric", 2)).toBe("475 ml milk");
    expect(shown("250 ml milk", "us", 0.5)).toBe("½ cup milk");
  });

  it("keeps the line's own words after the amount", () => {
    expect(shown("2 cups flour, sifted", "metric")).toBe("475 ml all-purpose flour, sifted");
  });

  it("says it converted, with the amount already scaled", () => {
    expect(convertLine(lineOf("1 cup milk"), "metric", { scale: 3, standardOf })).toMatchObject({
      kind: "converted",
      quantity: 710,
    });
  });
});

describe("lines left alone", () => {
  it.each([
    ["2 eggs", "no unit"],
    ["salt to taste", "no amount"],
    ["Juice of half a lemon", "kept as written"],
  ])("%s (%s) is shown as written", (line) => {
    const before = lineOf(line);
    for (const to of ["us", "metric"] as const) {
      expect(convertLine(before, to, { standardOf }).kind).toBe("same");
      expect(shown(line, to)).toBe(formatIngredient(before));
    }
  });

  it("leaves a line already in the measures chosen as it is", () => {
    expect(convertLine(lineOf("250 ml milk"), "metric", { standardOf }).kind).toBe("same");
    expect(convertLine(lineOf("1 cup milk"), "us", { standardOf }).kind).toBe("same");
    expect(shown("1 cup milk", "us", 2)).toBe("2 cups milk");
  });

  it("shows a range as written, and says so: the parser kept only its first number", () => {
    for (const line of [
      "1-2 cups milk",
      "2 to 3 cups milk",
      "1–2 tbsp olive oil",
      "½ to ¾ cup sugar",
    ]) {
      expect(convertLine(lineOf(line), "metric", { scale: 2, standardOf }).kind).toBe("written");
    }
    // A size is not a range: "1 - 12 oz chips" is one bag of twelve ounces, and those convert.
    expect(convertLine(lineOf("1 - 12 oz chips"), "metric", { standardOf })).toMatchObject({
      kind: "converted",
      quantity: 340,
    });
  });

  it("leaves a unit that is no set amount of anything alone, with nothing to say", () => {
    for (const line of [
      "2 cans tomatoes",
      "3 cloves garlic",
      "1 stick butter",
      "a pinch of salt",
    ]) {
      expect(convertLine(lineOf(line), "metric", { standardOf }).kind, line).toBe("same");
      expect(shown(line, "metric")).toBe(formatIngredient(lineOf(line)));
    }
    // Nor a range of them: "2-3 cloves" is not a measure.
    expect(convertLine(lineOf("2-3 cloves garlic"), "metric", { standardOf }).kind).toBe("same");
  });

  it("shows as written, and says so, a US or metric unit with no amount set", () => {
    const cup = fixtureUnits.find((entry) => entry.name === "cup");
    if (!cup) {
      throw new Error("no cup");
    }
    const unset = () => ({ ...cup, standardQuantity: null, standardUnit: null });
    expect(convertLine({ quantity: 1, unit: cup }, "metric", { standardOf: unset }).kind).toBe(
      "written",
    );
  });

  it("never turns a volume into a weight, or a weight into a volume", () => {
    const flour = convertLine(lineOf("2 cups flour"), "metric", { standardOf });
    expect(flour.kind === "converted" && flour.unit.name).toBe("milliliter");
    const butter = convertLine(lineOf("1 lb butter"), "metric", { standardOf });
    expect(butter.kind === "converted" && butter.unit.name).toBe("gram");
    const sugar = convertLine(lineOf("100 g sugar"), "us", { standardOf });
    expect(sugar.kind === "converted" && sugar.unit.name).toBe("ounce");
  });

  it("shows as written a US unit whose standard is not milliliters or grams, or is not set whole", () => {
    const unit = fixtureUnits.find((entry) => entry.name === "cup");
    if (!unit) {
      throw new Error("no cup");
    }
    const line = { quantity: 1, unit };
    for (const standard of [
      { standardQuantity: 3, standardUnit: "pints" },
      { standardQuantity: null, standardUnit: "ml" },
      { standardQuantity: 0, standardUnit: "ml" },
    ]) {
      const odd = () => ({ ...unit, system: "us" as const, ...standard });
      expect(convertLine(line, "metric", { standardOf: odd }).kind).toBe("written");
    }
    // A unit the household's list does not have: nothing is known of it.
    expect(convertLine(line, "metric", { standardOf: () => undefined }).kind).toBe("same");
  });

  it("converts a household's own unit with a standard and no system, either way", () => {
    const unit = {
      id: "mug",
      name: "mug",
      pluralName: "mugs",
      abbreviation: null,
      pluralAbbreviation: null,
      useAbbreviation: false,
      fraction: true,
    };
    const mug = () => ({
      id: "mug",
      system: null,
      standardQuantity: 300,
      standardUnit: "ml" as const,
    });
    expect(convertLine({ quantity: 1, unit }, "metric", { standardOf: mug })).toMatchObject({
      kind: "converted",
      quantity: 300,
    });
    expect(convertLine({ quantity: 1, unit }, "us", { standardOf: mug })).toMatchObject({
      kind: "converted",
      quantity: 1.25,
    });
  });

  it("changes nothing with no measures chosen", () => {
    const line = lineOf("1 cup milk");
    expect(showInUnits(line, undefined, { scale: 2, standardOf })).toEqual({
      line,
      scale: 2,
      kind: "same",
    });
  });
});

describe("oven temperatures in a step", () => {
  const degrees = (text: string) =>
    stepTemperatures(text).map(({ degrees, scale }) => `${degrees}${scale}`);

  it.each([
    ["Heat the oven to 350°F.", ["350F"]],
    ["Heat the oven to 180 °C.", ["180C"]],
    ["Bake at 350 degrees F for an hour.", ["350F"]],
    ["Bake at 375 degrees Fahrenheit.", ["375F"]],
    ["Heat the oven to 200C, or 180C fan.", ["200C", "180C"]],
    ["Bake at 400 F until golden.", ["400F"]],
    ["Bring the syrup to 115°C on a thermometer.", ["115C"]],
  ])("%s states %j", (text, expected) => {
    expect(degrees(text)).toEqual(expected);
  });

  it.each([
    ["Bake at 350 degrees for an hour.", "no scale"],
    ["Bake at 350-375°F.", "a range"],
    ["Bake at 180 to 200 °C.", "a range"],
    ["Add 2 C flour and 1 C sugar.", "cups, not degrees"],
    ["Cut into 12 F-shaped pieces.", "not an oven's heat"],
    ["Rest for 10 minutes.", "no temperature"],
  ])("%s states none (%s)", (text) => {
    expect(degrees(text)).toEqual([]);
  });

  it("rounds the other scale as an oven is set, and to the degree below oven heat", () => {
    expect(otherScale({ degrees: 350, scale: "F" })).toBe("180\u00a0°C");
    expect(otherScale({ degrees: 425, scale: "F" })).toBe("220\u00a0°C");
    expect(otherScale({ degrees: 180, scale: "C" })).toBe("350\u00a0°F");
    expect(otherScale({ degrees: 200, scale: "C" })).toBe("400\u00a0°F");
    expect(otherScale({ degrees: 115, scale: "C" })).toBe("239\u00a0°F");
    expect(otherScale({ degrees: 240, scale: "F" })).toBe("116\u00a0°C");
  });

  it("writes the other scale after the temperature, never in its place", () => {
    const step = "Heat the oven to 350°F and bake for 40 minutes.";
    const pieces = stepInUnits(step, "metric");
    expect(pieces).toEqual([
      { text: "Heat the oven to 350°F", other: "180\u00a0°C" },
      { text: " and bake for 40 minutes." },
    ]);
    expect(pieces.map((piece) => piece.text).join("")).toBe(step);
  });

  it("adds nothing to a temperature already in the scale of the measures chosen", () => {
    expect(stepInUnits("Heat the oven to 350°F.", "us")).toEqual([
      { text: "Heat the oven to 350°F." },
    ]);
    expect(stepInUnits("Heat the oven to 180 °C.", "us")).toEqual([
      { text: "Heat the oven to 180 °C", other: "350\u00a0°F" },
      { text: "." },
    ]);
  });
});
