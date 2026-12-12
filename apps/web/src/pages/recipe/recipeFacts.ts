import { formatDuration, formatQuantity, type Nutrition, type Recipe } from "@recipeflare/schema";

/** The amounts a recipe can be scaled by on the recipe view and in cook mode. */
export const SCALES = [0.5, 1, 2, 3] as const;
export type Scale = (typeof SCALES)[number];

export const SCALE_LABELS: Record<Scale, string> = { 0.5: "½×", 1: "1×", 2: "2×", 3: "3×" };
export const SCALE_NAMES: Record<Scale, string> = {
  0.5: "Half",
  1: "As written",
  2: "Double",
  3: "Triple",
};

/** What was done to the amounts, for the note under the switch. */
export const SCALE_DONE: Record<Scale, string> = {
  0.5: "Halved",
  1: "As written",
  2: "Doubled",
  3: "Tripled",
};

/**
 * What to call a line that was left alone while the rest were scaled. It says
 * what was not done to it, because that is what the cook has to do by hand.
 */
export function notScaledLabel(scale: number): string {
  if (scale === 0.5) {
    return "not halved";
  }
  if (scale === 2) {
    return "not doubled";
  }
  return scale === 3 ? "not tripled" : "not scaled";
}

/** The scale named in a page address, or 1 for anything else. */
export function parseScale(value: unknown): Scale {
  const number = typeof value === "string" ? Number(value) : value;
  return SCALES.find((scale) => scale === number) ?? 1;
}

/** The choice of measures as the address holds it: `?units=us` or `?units=metric`, and none for as written. */
export function parseUnits(value: unknown): "us" | "metric" | undefined {
  return value === "us" || value === "metric" ? value : undefined;
}

/** What a recipe's address, and cook mode's, holds: the scale and the measures, each left out when as written. */
export type RecipeSearch = { scale?: 0.5 | 2 | 3; units?: "us" | "metric" };

export function recipeSearch(raw: Record<string, unknown>): RecipeSearch {
  return searchOf(parseScale(raw.scale), parseUnits(raw.units));
}

export function searchOf(scale: Scale, units: "us" | "metric" | undefined): RecipeSearch {
  return { ...(scale === 1 ? {} : { scale }), ...(units ? { units } : {}) };
}

export type Fact = { label: string; value: string };

/**
 * The short facts under a recipe's title: times, servings and yield. Only what
 * the recipe states is listed. Servings and yield follow the scale; times do not.
 */
export function recipeFacts(
  recipe: Pick<
    Recipe,
    | "prepTimeSeconds"
    | "cookTimeSeconds"
    | "totalTimeSeconds"
    | "servings"
    | "yieldQuantity"
    | "yieldUnit"
  >,
  scale: number = 1,
): Fact[] {
  const facts: Fact[] = [];
  const { prepTimeSeconds: prep, cookTimeSeconds: cook } = recipe;
  if (prep !== null) {
    facts.push({ label: "Prep", value: formatDuration(prep) });
  }
  if (cook !== null) {
    facts.push({ label: "Cook", value: formatDuration(cook) });
  }
  // With no total stated, prep and cook are added, but only when both are given:
  // one of them alone would only repeat itself.
  const total = recipe.totalTimeSeconds ?? (prep !== null && cook !== null ? prep + cook : null);
  if (total !== null) {
    facts.push({ label: "Total", value: formatDuration(total) });
  }
  if (recipe.servings !== null) {
    facts.push({ label: "Serves", value: formatQuantity(recipe.servings * scale) });
  }
  if (recipe.yieldQuantity !== null) {
    const amount = formatQuantity(recipe.yieldQuantity * scale);
    facts.push({
      label: "Makes",
      value: recipe.yieldUnit ? `${amount} ${recipe.yieldUnit}` : amount,
    });
  }
  return facts;
}

const NUTRITION_LABELS: [keyof Nutrition, string][] = [
  ["calories", "Calories"],
  ["fatContent", "Fat"],
  ["saturatedFatContent", "Saturated fat"],
  ["unsaturatedFatContent", "Unsaturated fat"],
  ["transFatContent", "Trans fat"],
  ["cholesterolContent", "Cholesterol"],
  ["sodiumContent", "Sodium"],
  ["carbohydrateContent", "Carbohydrate"],
  ["fiberContent", "Fiber"],
  ["sugarContent", "Sugar"],
  ["proteinContent", "Protein"],
];

/** The nutrition values a recipe states, in the order a label prints them. */
export function nutritionFacts(nutrition: Nutrition | null): Fact[] {
  if (!nutrition) {
    return [];
  }
  return NUTRITION_LABELS.flatMap(([key, label]) => {
    const value = nutrition[key];
    return value ? [{ label, value }] : [];
  });
}

/** The site a link points at, without the "www". Null when the text is not a link. */
export function linkHost(url: string | null): string | null {
  if (!url) {
    return null;
  }
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** True when a recipe has nothing but its title. */
export function isTitleOnly(recipe: Recipe): boolean {
  return (
    recipe.description === "" &&
    recipe.ingredientSections.every((section) => section.items.length === 0) &&
    recipe.stepSections.every((section) => section.steps.length === 0) &&
    recipe.notes.length === 0 &&
    recipe.assets.length === 0 &&
    recipeFacts(recipe).length === 0 &&
    nutritionFacts(recipe.nutrition).length === 0 &&
    recipe.sourceName === null &&
    recipe.sourceUrl === null
  );
}
