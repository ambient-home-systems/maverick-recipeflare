import { z } from "zod";
import type { UnitRef } from "./lists";
import { statesRange } from "./parse-ingredient";
import type { Ingredient } from "./recipe";

/**
 * Showing a recipe in US or metric measures (Phase 5 plan, §5.1). A rule, like
 * the ingredient parser: it runs in the browser with no network, reads only
 * what it is sure of, and changes nothing saved. A wrong amount is worse than
 * none, so a line it cannot be sure of is shown as written.
 */

/** The measures a unit belongs to. A unit in neither (a pinch, a can) has none. */
export const UnitSystem = z.enum(["us", "metric"]);
export type UnitSystem = z.infer<typeof UnitSystem>;

/** What a unit's standard is counted in: milliliters for a volume, grams for a weight. */
export const StandardUnit = z.enum(["ml", "g"]);
export type StandardUnit = z.infer<typeof StandardUnit>;

/** What the rule needs to know of a unit: its system and how much one of it is. */
export type UnitStandard = {
  id: string;
  system: UnitSystem | null;
  standardQuantity: number | null;
  standardUnit: string | null;
};

/** Looks a line's unit up among the household's units. */
export type StandardOf = (unitId: string) => UnitStandard | undefined;

export function standardsOf(units: readonly UnitStandard[]): StandardOf {
  const byId = new Map(units.map((unit) => [unit.id, unit]));
  return (unitId) => byId.get(unitId);
}

/** Milliliters or grams in one of each measure the rule writes, and in each seeded unit. */
export const MEASURES = {
  teaspoon: 4.92892159375,
  tablespoon: 14.78676478125,
  fluidOunce: 29.5735295625,
  cup: 236.5882365,
  pint: 473.176473,
  quart: 946.352946,
  gallon: 3785.411784,
  ounce: 28.349523125,
  pound: 453.59237,
} as const;

/** The units a converted amount is written in. They are the rule's own, not the household's. */
function measure(
  key: string,
  name: string,
  pluralName: string,
  abbreviation: string | null,
  fraction: boolean,
): UnitRef {
  return {
    id: `measure:${key}`,
    name,
    pluralName,
    abbreviation,
    pluralAbbreviation: abbreviation,
    useAbbreviation: abbreviation !== null,
    fraction,
  };
}
const CUP = measure("cup", "cup", "cups", null, true);
const TABLESPOON = measure("tablespoon", "tablespoon", "tablespoons", "tbsp", true);
const TEASPOON = measure("teaspoon", "teaspoon", "teaspoons", "tsp", true);
const POUND = measure("pound", "pound", "pounds", "lb", true);
const OUNCE = measure("ounce", "ounce", "ounces", "oz", true);
const MILLILITER = measure("milliliter", "milliliter", "milliliters", "ml", false);
const LITER = measure("liter", "liter", "liters", null, false);
const GRAM = measure("gram", "gram", "grams", "g", false);
const KILOGRAM = measure("kilogram", "kilogram", "kilograms", "kg", false);

const roundTo = (value: number, step: number) => Math.round(value / step) * step;

/** Grams or milliliters as a cook measures them: to 5 above 20, to 1 above 5, to a half below. */
function metricAmount(base: number, small: UnitRef, large: UnitRef): Amount {
  const step = base > 20 ? 5 : base >= 5 ? 1 : 0.5;
  const rounded = Math.max(roundTo(base, step), 0.5);
  if (rounded >= 1000) {
    return { quantity: roundTo(base / 1000, 0.05), unit: large };
  }
  return { quantity: rounded, unit: small };
}

/** Spoons to a half, and below one spoon to a quarter, never less than an eighth. */
function spoons(count: number): number {
  return count >= 1 ? roundTo(count, 0.5) : Math.max(roundTo(count, 0.25), 0.125);
}

function usVolume(ml: number): Amount {
  const cups = ml / MEASURES.cup;
  const quarters = roundTo(cups, 0.25);
  // A quarter cup out by more than a tenth is a poor measure; spoons say it better below a cup.
  if (quarters >= 0.25 && (cups >= 1 || Math.abs(quarters - cups) <= cups * 0.1)) {
    return { quantity: quarters, unit: CUP };
  }
  const tablespoons = ml / MEASURES.tablespoon;
  if (roundTo(tablespoons, 0.5) >= 1) {
    return { quantity: roundTo(tablespoons, 0.5), unit: TABLESPOON };
  }
  return { quantity: spoons(ml / MEASURES.teaspoon), unit: TEASPOON };
}

function usWeight(grams: number): Amount {
  const pounds = grams / MEASURES.pound;
  if (pounds >= 2) {
    return { quantity: roundTo(pounds, 0.25), unit: POUND };
  }
  return { quantity: spoons(grams / MEASURES.ounce), unit: OUNCE };
}

type Amount = { quantity: number; unit: UnitRef };

/** What the rule reads of a line: its amount and unit, and its own words for a range. */
type ConvertibleLine = Pick<Ingredient, "quantity" | "unit"> & { originalText?: string | null };

/**
 * What became of a line in the measures chosen:
 * - `converted`: its amount in the other measures, `quantity` already scaled;
 * - `same`: nothing to convert: no amount, no unit, a unit that is no set
 *   amount of anything (a clove, a can), or one already in those measures;
 * - `written`: an amount it cannot be sure of (a range, or a US or metric
 *   unit with no amount set), shown as written.
 */
export type LineInUnits =
  | { kind: "converted"; quantity: number; unit: UnitRef }
  | { kind: "same" }
  | { kind: "written" };

/**
 * A line in US or metric measures, at `scale`. Volume becomes volume and
 * weight becomes weight, never one for the other: that would need each food's
 * density. Only a line whose amount and unit were read is converted; a line
 * kept as written, a range, and a line's own words are left alone.
 */
export function convertLine(
  line: ConvertibleLine,
  to: UnitSystem,
  options: { scale?: number; standardOf: StandardOf },
): LineInUnits {
  if (line.quantity === null || line.unit === null) {
    return { kind: "same" };
  }
  const standard = options.standardOf(line.unit.id);
  if (standard === undefined || standard.system === to) {
    return { kind: "same" };
  }
  const per = standard.standardQuantity ?? null;
  const base = StandardUnit.safeParse(standard.standardUnit);
  if (per === null || !(per > 0) || !base.success) {
    // A clove, a can, a pinch: no set amount and no measures, so nothing to convert.
    // A unit in US or metric measures with no amount set is one the rule cannot read.
    return { kind: standard.system ? "written" : "same" };
  }
  // The parser keeps a range's first number; the line's words keep the range.
  if (line.originalText && statesRange(line.originalText)) {
    return { kind: "written" };
  }
  const amount = line.quantity * (options.scale ?? 1) * per;
  if (!(amount > 0)) {
    return { kind: "written" };
  }
  const result =
    to === "metric"
      ? base.data === "ml"
        ? metricAmount(amount, MILLILITER, LITER)
        : metricAmount(amount, GRAM, KILOGRAM)
      : base.data === "ml"
        ? usVolume(amount)
        : usWeight(amount);
  return { kind: "converted", ...result };
}

// --- Oven temperatures in a step ---

/** A temperature a step states with its scale: "350°F", "180 °C", "350 degrees F", "200C". */
export type StatedTemperature = {
  /** Where it ends in the step's words, so the other scale can be written after it. */
  end: number;
  degrees: number;
  scale: "F" | "C";
};

/**
 * How a step states a temperature, each with whether it holds only in an
 * oven's range. A degree sign, the word "degrees" or a scale's own name leave
 * no doubt; a bare capital ("200C", "400 F") does only at oven heat, so that
 * "2 C flour" stays a cup.
 */
const PATTERNS: readonly [RegExp, boolean][] = [
  [/(?<![\d.,/])(\d{2,3})\s?[°º˚]\s?(F|C)\b/gi, false],
  [/(?<![\d.,/])(\d{2,3})\s?degrees?\s(F|C|Fahrenheit|Celsius|Centigrade)\b/gi, false],
  [/(?<![\d.,/])(\d{2,3})\s?(Fahrenheit|Celsius|Centigrade)\b/gi, false],
  [/(?<![\d.,/])(\d{2,3})\s?(F|C)\b/g, true],
];
/** "350 to 375", "180-200": a range states no one temperature. */
const RANGE_BEFORE = /\d\s*(?:°\s*[FC]?\s*)?(?:-|–|to|or)\s*$/i;
const RANGE_AFTER = /^\s*(?:-|–|to|or)\s*\d/i;

/**
 * The temperatures a step states. A range, and a number with no scale
 * ("350 degrees"), are left alone: which one, or which scale, is not stated.
 */
export function stepTemperatures(text: string): StatedTemperature[] {
  const found = new Map<number, StatedTemperature>();
  for (const [pattern, ovenOnly] of PATTERNS) {
    for (const match of text.matchAll(pattern)) {
      const start = match.index ?? 0;
      const end = start + match[0].length;
      const degrees = Number(match[1]);
      const scale = (match[2] ?? "").charAt(0).toUpperCase() === "F" ? "F" : "C";
      if (found.has(start) || (ovenOnly && !inOvenRange(degrees, scale))) {
        continue;
      }
      if (RANGE_BEFORE.test(text.slice(0, start)) || RANGE_AFTER.test(text.slice(end))) {
        continue;
      }
      found.set(start, { end, degrees, scale });
    }
  }
  return [...found.values()].sort((a, b) => a.end - b.end);
}

function inOvenRange(degrees: number, scale: "F" | "C"): boolean {
  return scale === "F" ? degrees >= 200 && degrees <= 575 : degrees >= 90 && degrees <= 300;
}

/**
 * A temperature in the other scale, rounded as an oven is set: Celsius to 10
 * and Fahrenheit to 25 at oven heat, to the degree below it, where a
 * thermometer is read.
 */
export function otherScale(temperature: Pick<StatedTemperature, "degrees" | "scale">): string {
  if (temperature.scale === "F") {
    const celsius = ((temperature.degrees - 32) * 5) / 9;
    return `${celsius >= 150 ? roundTo(celsius, 10) : Math.round(celsius)}\u00a0°C`;
  }
  const fahrenheit = (temperature.degrees * 9) / 5 + 32;
  return `${fahrenheit >= 300 ? roundTo(fahrenheit, 25) : Math.round(fahrenheit)}\u00a0°F`;
}

/**
 * A step's words in pieces, each with the other scale to write after it when
 * it ends in a temperature stated in the scale the measures chosen do not use.
 * Joined, the pieces are the words as written.
 */
export function stepInUnits(text: string, to: UnitSystem): { text: string; other?: string }[] {
  const pieces: { text: string; other?: string }[] = [];
  let from = 0;
  for (const temperature of stepTemperatures(text)) {
    if ((to === "metric") !== (temperature.scale === "F")) {
      continue;
    }
    pieces.push({ text: text.slice(from, temperature.end), other: otherScale(temperature) });
    from = temperature.end;
  }
  if (from < text.length || pieces.length === 0) {
    pieces.push({ text: text.slice(from) });
  }
  return pieces;
}

/**
 * A line as it is shown in the measures chosen: converted, with its amount
 * already scaled, or as it was with the scale still to apply. Write it with
 * `formatIngredient(shown.line, { scale: shown.scale })`. With no measures
 * chosen, every line is as written.
 */
export function showInUnits<T extends ConvertibleLine>(
  line: T,
  to: UnitSystem | undefined,
  options: { scale?: number; standardOf: StandardOf },
): { line: T; scale: number; kind: LineInUnits["kind"] } {
  const scale = options.scale ?? 1;
  if (!to) {
    return { line, scale, kind: "same" };
  }
  const result = convertLine(line, to, options);
  return result.kind === "converted"
    ? {
        line: { ...line, quantity: result.quantity, unit: result.unit },
        scale: 1,
        kind: "converted",
      }
    : { line, scale, kind: result.kind };
}
