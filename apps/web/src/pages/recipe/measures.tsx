import {
  convertLine,
  formatIngredient,
  type Ingredient,
  ingredientAmount,
  type StandardOf,
  type Step,
  showInUnits,
  stepInUnits,
  stepTemperatures,
  type UnitSystem,
} from "@recipeflare/schema";
import { Mark } from "../../ui/Field";

/**
 * Showing a recipe in US or metric measures. The rule is the shared
 * package's (`convertLine()`); these are the words and pieces the recipe view
 * and cook mode write it with, so the two never disagree. Nothing saved changes.
 */

/** The measures chosen, and how to find how much one of a line's units is. */
export type Measures = { to: UnitSystem; standardOf: StandardOf };

export const UNITS_DONE: Record<UnitSystem, string> = {
  us: "In US measures",
  metric: "In metric measures",
};

/**
 * An ingredient line at `scale` in the measures chosen, with its amount set
 * heavier. A converted amount reads "≈ 235 ml", so it is never taken for what
 * the recipe said.
 */
export function IngredientText({
  item,
  scale,
  measures,
}: {
  item: Ingredient;
  scale: number;
  measures?: Measures;
}) {
  const shown = showInUnits(item, measures?.to, {
    scale,
    standardOf: measures?.standardOf ?? (() => undefined),
  });
  const text = formatIngredient(shown.line, { scale: shown.scale });
  const amount = ingredientAmount(shown.line, { scale: shown.scale });
  const converted = shown.kind === "converted";
  return (
    <>
      {amount ? (
        <span className="font-semibold">
          {converted ? (
            <>
              <span aria-hidden="true">≈&nbsp;</span>
              <span className="sr-only">about </span>
            </>
          ) : null}
          {amount}
        </span>
      ) : null}
      {text.slice(amount.length)}
    </>
  );
}

/**
 * What sits after a line in the measures chosen: the amount as the recipe
 * wrote it (at the scale) after a converted one, or "as written" after an
 * amount the rule could not be sure of. Nothing after a line left as it was.
 */
export function MeasuresMark({
  item,
  scale,
  measures,
  large = false,
}: {
  item: Ingredient;
  scale: number;
  measures?: Measures;
  large?: boolean;
}) {
  if (!measures) {
    return null;
  }
  const result = convertLine(item, measures.to, { scale, standardOf: measures.standardOf });
  if (result.kind === "converted") {
    return (
      <Mark large={large}>
        <span className="sr-only">written as </span>
        {ingredientAmount(item, { scale })}
      </Mark>
    );
  }
  return result.kind === "written" ? <Mark large={large}>as written</Mark> : null;
}

/** A step's words, with the other scale after each oven temperature in the measures chosen. */
export function StepText({ text, measures }: { text: string; measures?: Measures }) {
  if (!measures) {
    return <>{text}</>;
  }
  return (
    <>
      {stepInUnits(text, measures.to).map((piece, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the pieces of one step's words, in order
        <span key={index}>
          {piece.text}
          {piece.other ? <span className="font-semibold"> ({piece.other})</span> : null}
        </span>
      ))}
    </>
  );
}

/**
 * Whether the measures switch would change anything: a line that converts
 * either way, or a step that states an oven temperature.
 */
export function hasMeasures(
  lines: readonly Ingredient[],
  steps: readonly Pick<Step, "text">[],
  standardOf: StandardOf,
): boolean {
  return (
    lines.some((line) =>
      (["us", "metric"] as const).some(
        (to) => convertLine(line, to, { standardOf }).kind === "converted",
      ),
    ) || steps.some((step) => stepTemperatures(step.text).length > 0)
  );
}

/** How many lines the measures chosen left as written, for the band that says what was done. */
export function writtenCount(
  lines: readonly Ingredient[],
  scale: number,
  measures: Measures,
): number {
  return lines.filter(
    (line) =>
      convertLine(line, measures.to, { scale, standardOf: measures.standardOf }).kind === "written",
  ).length;
}

/** The band under the switches, in the measures chosen. */
export function MeasuresDone({
  measures,
  written,
  className = "",
}: {
  measures: Measures;
  written: number;
  className?: string;
}) {
  return (
    <p className={`px-4 py-2 text-sm ${className}`} role="status">
      <span className="font-semibold">{UNITS_DONE[measures.to]}.</span> ≈ marks a converted amount,
      with the recipe's own beside it; oven temperatures get the other scale.{" "}
      {written > 0
        ? `${written} ${written === 1 ? "line is" : "lines are"} kept as written: a range, or a unit with no amount set. `
        : ""}
      Nothing saved changes.
    </p>
  );
}

/** As written, US or metric. A group of radio buttons drawn as one switch, as the scale is. */
export function UnitsControl({
  units,
  onUnits,
}: {
  units: UnitSystem | undefined;
  onUnits: (units: UnitSystem | undefined) => void;
}) {
  const options: { value: UnitSystem | undefined; label: string }[] = [
    { value: undefined, label: "As written" },
    { value: "us", label: "US" },
    { value: "metric", label: "Metric" },
  ];
  return (
    <fieldset className="flex max-w-full flex-wrap items-center gap-1 rounded-md border border-rule-strong bg-surface p-1">
      <legend className="sr-only">Measures</legend>
      {options.map((option) => (
        <label
          key={option.label}
          className={`transition-rf relative grid min-h-touch min-w-touch cursor-pointer place-items-center rounded-sm px-2 text-base font-semibold has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-focus ${
            units === option.value ? "bg-primary text-on-primary" : "text-ink hover:bg-surface-sunk"
          }`}
        >
          <input
            type="radio"
            name="units"
            value={option.value ?? "written"}
            checked={units === option.value}
            onChange={() => onUnits(option.value)}
            className="sr-only"
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}
