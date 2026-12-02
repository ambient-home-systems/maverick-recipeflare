import { type DraftDoubt, type RecipeDraft, readQuantity } from "@recipeflare/schema";
import { doubtText } from "./build";
import { sourceOf } from "./sourceCheck";

/**
 * What a video says is not what it writes (docs/phase-3-plan.md §4.2). A
 * transcript mishears amounts: "fifteen" and "fifty", "a third" and "a 3rd".
 * These rules mark, for review, an ingredient line that only the transcript or
 * the captions have, and an amount the video says differently from the line.
 * Rules, not a model; they mark and never change a line.
 */

export const HEARD_ONLY = "Heard in the video, not written anywhere: check the amount.";

/** Numbers as a cook says them. */
const SAID: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  half: 0.5,
};

/** The amount a few words say, written or said: "2", "1/2", "two", "a". */
function amountOf(words: string): number | null {
  const said = SAID[words.toLowerCase()];
  if (said !== undefined) {
    return said;
  }
  return readQuantity(words)?.quantity ?? null;
}

/** The food a line names, as the last word before its notes: "flour" of "2 cups flour, sifted". */
function foodWord(line: string): string | null {
  const head = line.split(/[,(;]/)[0] ?? "";
  const word = head
    .trim()
    .split(/\s+/)
    .at(-1)
    ?.toLowerCase()
    .replace(/[^a-z]/g, "");
  return word && word.length >= 3 && !/^\d/.test(word) ? word : null;
}

/** The amounts the heard text gives a food: "two cups of flour" gives 2 for "flour". */
export function saidAmounts(heard: string, food: string): { amount: number; said: string }[] {
  const pattern = new RegExp(
    `\\b(\\d+(?:[./]\\d+)?|${Object.keys(SAID).join("|")})\\s+((?:[a-z]+\\s+){0,3}?)${food}s?\\b`,
    "gi",
  );
  return [...heard.matchAll(pattern)].flatMap((match) => {
    const amount = amountOf(match[1] ?? "");
    return amount === null ? [] : [{ amount, said: match[0] }];
  });
}

/**
 * The doubts the heard words raise about a draft's ingredient lines. `written`
 * is what was written: the post text and the words on screen. `heard` is what
 * was said: the captions and the transcript. A line only `heard` has is
 * marked; a line `written` has is marked when the video says the same food
 * with a different amount, and only then.
 */
export function heardDoubts(draft: RecipeDraft, written: string, heard: string): DraftDoubt[] {
  if (heard.trim() === "") {
    return [];
  }
  const inWritten = sourceOf(written);
  const inHeard = sourceOf(heard);
  const lines = draft.ingredientSections.flatMap((section) => section.items);
  const doubts: DraftDoubt[] = [];
  lines.forEach((item, index) => {
    const line = item.originalText ?? "";
    if (line === "") {
      return;
    }
    const where = `ingredient:${index}`;
    if (!inWritten.hasRun(line)) {
      if (inHeard.hasRun(line)) {
        doubts.push({ where, why: doubtText(HEARD_ONLY) });
      }
      return;
    }
    const amount = readQuantity(line)?.quantity;
    const food = foodWord(line);
    if (amount === undefined || food === null) {
      return;
    }
    const said = saidAmounts(heard, food);
    if (said.length > 0 && said.every((one) => Math.abs(one.amount - amount) > 1e-9)) {
      const first = said[0]?.said ?? "";
      doubts.push({
        where,
        why: doubtText(
          `The video says “${first}”, where the line says ${amount}: check the amount.`,
        ),
      });
    }
  });
  return doubts;
}
