import {
  type DraftDoubt,
  LIMITS,
  RecipeDraft,
  readStatedDuration,
  videoSourceParts,
} from "@recipeflare/schema";
import { z } from "zod";
import { AiFailure } from "../ai/failure";
import { BUILD_PROMPT, METHOD_PROMPT, VIDEO_BUILD_PROMPT } from "../ai/prompts";
import type { AiRunner } from "../ai/runner";
import { PermanentImportError } from "./runner";
import { quoted, type Source, sourceOf, wordsOf } from "./sourceCheck";
import { readYield } from "./url";

/**
 * The `build` stage: a draft from text. See docs/phase-2-plan.md §4 and §5.
 *
 * A model copies the recipe out of the text, and code then checks what it
 * wrote against the text. A word the text does not have is not silently
 * accepted: the line is kept and marked as a doubt, for the cook to check.
 */

const nullableText = z.string().nullable();

/**
 * What the model is asked to fill. It is plainer than a `RecipeDraft` on
 * purpose: text as written and nothing to work out, so there is less to get
 * wrong. Amounts, units and foods are read from the lines afterwards by the
 * same rules as a typed line; times are read from their words by code. Every
 * field is required, which is what a model's structured output keeps to best.
 */
export const Reading = z.object({
  recipe: z.boolean(),
  title: z.string(),
  description: z.string(),
  yield: nullableText,
  prepTime: nullableText,
  cookTime: nullableText,
  totalTime: nullableText,
  source: nullableText,
  ingredients: z.array(z.object({ section: nullableText, line: z.string(), doubt: nullableText })),
  steps: z.array(z.object({ section: nullableText, text: z.string(), doubt: nullableText })),
  notes: z.array(z.string()),
});
export type Reading = z.infer<typeof Reading>;

/**
 * What the model is asked to fill when it writes a video's method: the steps
 * and notes alone, in its own words (`METHOD_PROMPT`).
 */
export const Method = z.object({
  steps: z.array(z.object({ section: nullableText, text: z.string() })),
  notes: z.array(z.string()),
});
export type Method = z.infer<typeof Method>;

/** Headings that say what a list is, not which part of the recipe it is for. */
const PLAIN_HEADING =
  /^(?:ingredients?|method|directions?|instructions?|steps?|preparation|you will need|what you need)\W*$/i;

const tooThin = () =>
  new PermanentImportError("too_thin", "There was not enough there to make a recipe from.");

/** A heading the text really has, and that names a part of the recipe; otherwise none. */
function heading(section: string | null, source: Source): string | null {
  const title = section?.trim().replace(/:$/, "").trim() ?? "";
  if (title === "" || PLAIN_HEADING.test(title) || source.missing(title).length > 0) {
    return null;
  }
  return title.slice(0, LIMITS.sectionTitleLength);
}

/** Entries that follow one another under the same heading, gathered into sections. */
function sections<T, R>(
  entries: readonly T[],
  headingOf: (entry: T) => string | null,
  item: (entry: T) => R,
): { title: string | null; rows: R[] }[] {
  const grouped: { title: string | null; rows: R[] }[] = [];
  for (const entry of entries) {
    const title = headingOf(entry);
    const last = grouped.at(-1);
    if (last && last.title === title) {
      last.rows.push(item(entry));
    } else {
      grouped.push({ title, rows: [item(entry)] });
    }
  }
  return grouped;
}

/** Something stated in a few words, kept only if the text really says it. */
function stated(value: string | null, source: Source, max: number): string | null {
  const text = value?.trim() ?? "";
  return text !== "" && source.missing(text).length === 0 ? text.slice(0, max) : null;
}

export const doubtText = (why: string) => why.trim().slice(0, LIMITS.doubtLength);

/**
 * How a recipe's steps were got from its text. `copied`: as written, every
 * word checked against the text. `written`: in a model's own words from what
 * a video said or showed (Phase 3 plan, decision 15), checked for what they
 * name, not how they say it. `foods` are the household's foods, each as its name, plural
 * and other spellings, which a written step must not bring in.
 */
export type StepsFrom = { by: "copied" } | { by: "written"; foods: readonly (readonly string[])[] };

/** Numbers a video may spell out, as the figures a step may write them in. */
const NUMBER_WORDS: Record<string, string> = {
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  ten: "10",
  eleven: "11",
  twelve: "12",
  fifteen: "15",
  twenty: "20",
  thirty: "30",
  forty: "40",
  fifty: "50",
  sixty: "60",
  ninety: "90",
  hundred: "100",
  dozen: "12",
  half: "1/2",
  halves: "1/2",
  third: "1/3",
  thirds: "1/3",
  quarter: "1/4",
  quarters: "1/4",
};

/** The numbers in a text, spelled-out ones as figures: "two cups, 350 degrees" has 2 and 350. */
function numbersOf(text: string): string[] {
  return wordsOf(text).flatMap((word) => {
    if (/^\d/.test(word)) {
      return [word.replace(/,(?=\d{3}\b)/g, "")];
    }
    const figure = NUMBER_WORDS[word];
    return figure === undefined ? [] : [figure];
  });
}

/**
 * What a step written from a video names that the video did not give: a
 * number (an amount, a time, a temperature, a size) or one of the household's
 * foods. Rewording is not checked: a written step is never in the video's words.
 */
export function unsaid(
  written: string,
  source: Source,
  said: string,
  foods: readonly (readonly string[])[],
): string[] {
  const saidNumbers = new Set(numbersOf(said));
  const numbers = numbersOf(written).filter((number) => !saidNumbers.has(number));
  const step = sourceOf(written);
  // A food is said when any of its spellings was: "eggs" in a step, "egg" in the video.
  const named = foods.flatMap((forms) => {
    const used = forms.find((form) => step.hasRun(form));
    return used !== undefined && !forms.some((form) => source.hasRun(form)) ? [used] : [];
  });
  return [...new Set([...numbers, ...named])];
}

/** Said when most of a video's steps are what was said, word for word. */
export const COPIED_DOUBT =
  "These steps are what was said in the video, word for word, not a method written from it. Rewrite them, checking them against the video.";

/**
 * Whether steps written from a video are still what was said in it: three or
 * more, and at least half of them, each three words or longer and found word
 * for word in its speech or captions. Words on screen are not counted: a
 * step shown on screen may be a step as it stands.
 */
export function copiedSpeech(steps: readonly string[], text: string): boolean {
  const said = sourceOf(
    videoSourceParts(text)
      .filter(({ part }) => part === "heard" || part === "captions")
      .map((part) => part.text)
      .join("\n"),
  );
  const copied = steps.filter((step) => wordsOf(step).length >= 3 && said.hasRun(step));
  return copied.length >= 3 && copied.length * 2 >= steps.length;
}

/**
 * Makes a draft of what a model read, checked against the text it read from.
 * Throws `too_thin` when there is no recipe in it.
 */
export function draftFromReading(
  reading: Reading,
  text: string,
  from: StepsFrom = { by: "copied" },
): RecipeDraft {
  const source = sourceOf(text);
  const ingredients = reading.ingredients.filter((entry) => entry.line.trim() !== "");
  const steps = reading.steps.filter((entry) => entry.text.trim() !== "");
  if (!reading.recipe || (ingredients.length === 0 && steps.length === 0)) {
    throw tooThin();
  }

  const doubts: DraftDoubt[] = [];
  const doubt = (where: string, why: string) => doubts.push({ where, why: doubtText(why) });
  /** Flags `written` when it has words the text does not. `subject` starts the sentence: "The title". */
  const invented = (where: string, written: string, subject = "") => {
    const absent = source.missing(written);
    if (absent.length > 0) {
      const has = absent.length === 1 ? "has a word that is not" : "has words that are not";
      const sentence = `${subject} ${has} in the text: ${quoted(absent)}.`.trim();
      doubt(where, sentence.charAt(0).toUpperCase() + sentence.slice(1));
    }
    return absent.length > 0;
  };

  const title = reading.title.trim();
  invented("title", title, "The title");
  const description = reading.description.trim();
  invented("description", description, "The description");

  ingredients.forEach((entry, index) => {
    const where = `ingredient:${index}`;
    if (entry.doubt?.trim()) {
      doubt(where, entry.doubt);
    }
    // An ingredient line is short and is copied whole. One that is not in the
    // text word for word is where an amount gets attached to the wrong thing.
    if (!invented(where, entry.line) && !source.hasRun(entry.line)) {
      doubt(where, "Is not written this way in the text. Check the amount and the wording.");
    }
  });
  /** A step or note written from a video, flagged when it names what the video did not give. */
  const named = (where: string, written: string) => {
    if (from.by !== "written") {
      invented(where, written);
      return;
    }
    const absent = unsaid(written, source, text, from.foods);
    if (absent.length > 0) {
      doubt(
        where,
        `Names what the video did not give: ${quoted(absent)}. Check it against the video.`,
      );
    }
  };
  if (
    from.by === "written" &&
    copiedSpeech(
      steps.map((entry) => entry.text),
      text,
    )
  ) {
    doubt("step:0", COPIED_DOUBT);
  }
  steps.forEach((entry, index) => {
    const where = `step:${index}`;
    if (entry.doubt?.trim()) {
      doubt(where, entry.doubt);
    }
    named(where, entry.text);
  });
  const notes = reading.notes.map((note) => note.trim()).filter((note) => note !== "");
  notes.forEach((note, index) => {
    named(`note:${index}`, note);
  });

  const made = readYield(stated(reading.yield, source, 200));
  const time = (value: string | null) => {
    const said = stated(value, source, 100);
    return said === null ? null : readStatedDuration(said);
  };

  return RecipeDraft.parse({
    title: title.slice(0, LIMITS.titleLength),
    description: description.slice(0, LIMITS.descriptionLength),
    ...made,
    prepTimeSeconds: time(reading.prepTime),
    cookTimeSeconds: time(reading.cookTime),
    totalTimeSeconds: time(reading.totalTime),
    sourceName: stated(reading.source, source, LIMITS.sourceNameLength),
    ingredientSections: sections(
      ingredients,
      (entry) => heading(entry.section, source),
      (entry) => ({ originalText: entry.line.trim().slice(0, LIMITS.ingredientTextLength) }),
    ).map(({ title: sectionTitle, rows }) => ({ title: sectionTitle, items: rows })),
    stepSections: sections(
      steps,
      (entry) => heading(entry.section, source),
      (entry) => ({ text: entry.text.trim().slice(0, LIMITS.stepTextLength) }),
    ).map(({ title: sectionTitle, rows }) => ({ title: sectionTitle, steps: rows })),
    notes: notes.map((note) => ({ title: "", text: note.slice(0, LIMITS.noteTextLength) })),
    doubts,
  });
}

/**
 * What a reader was unsure of, placed on the part of the draft it is about:
 * the first ingredient line or step that has those words, or the title. What
 * cannot be placed is still said, about the recipe as a whole.
 */
export function doubtsAbout(
  draft: RecipeDraft,
  unsure: readonly { words: string; why: string }[],
): DraftDoubt[] {
  const lines = draft.ingredientSections.flatMap((section) => section.items);
  const steps = draft.stepSections.flatMap((section) => section.steps);
  const has = (text: string, words: string) => words !== "" && sourceOf(text).hasRun(words);
  const doubts: DraftDoubt[] = [];
  for (const { words, why } of unsure) {
    const line = lines.findIndex((item) => has(item.originalText, words));
    const step = line === -1 ? steps.findIndex((item) => has(item.text, words)) : -1;
    const where =
      line !== -1
        ? `ingredient:${line}`
        : step !== -1
          ? `step:${step}`
          : has(draft.title, words)
            ? "title"
            : "card";
    const said = why || "Hard to read on the card.";
    const sentence = doubtText(where === "card" && words !== "" ? `“${words}”: ${said}` : said);
    if (!doubts.some((doubt) => doubt.where === where && doubt.why === sentence)) {
      doubts.push({ where, why: sentence });
    }
  }
  return doubts;
}

/**
 * Asks a model to write a video's method from its words and the ingredient
 * lines already copied out of them. Null when it could not: the write-up's
 * own steps then stand. Like `details`, this cannot fail an import.
 */
async function writeMethod(text: string, reading: Reading, ai: AiRunner): Promise<Method | null> {
  const lines = reading.ingredients
    .map((entry) => entry.line.trim())
    .filter((line) => line !== "")
    .map((line) => `- ${line}`);
  try {
    const answer = await ai.run({
      task: "build",
      promptVersion: METHOD_PROMPT.version,
      system: METHOD_PROMPT.system,
      prompt: `The ingredients:\n${lines.length > 0 ? lines.join("\n") : "None were given."}\n\nThe video's words:\n\n${text}`,
      schema: Method,
      schemaName: "recipe_method",
      maxTokens: 6000,
    });
    return answer.value;
  } catch (error) {
    if (error instanceof AiFailure) {
      return null;
    }
    throw error;
  }
}

/**
 * Asks a model to copy the recipe out of `text`, or, for a video whose recipe
 * was said or shown, to copy its ingredients, and then, in a call of its own,
 * to write its method (`writeMethod()`). Checks what it wrote.
 */
export async function buildDraft(
  text: string,
  ai: AiRunner,
  from: StepsFrom = { by: "copied" },
): Promise<RecipeDraft> {
  if (text.trim() === "") {
    throw tooThin();
  }
  const prompt = from.by === "written" ? VIDEO_BUILD_PROMPT : BUILD_PROMPT;
  const answer = await ai.run({
    task: "build",
    promptVersion: prompt.version,
    system: prompt.system,
    prompt: `The text:\n\n${text}`,
    schema: Reading,
    schemaName: "recipe_reading",
    // A long recipe, written out once, with room for the model to think first.
    maxTokens: 12_000,
  });
  let reading = answer.value;
  if (from.by === "written" && reading.recipe) {
    const method = await writeMethod(text, reading, ai);
    const steps = method?.steps.filter((step) => step.text.trim() !== "") ?? [];
    if (method && steps.length > 0) {
      reading = {
        ...reading,
        steps: steps.map((step) => ({ section: step.section, text: step.text, doubt: null })),
        notes: method.notes,
      };
    }
  }
  return draftFromReading(reading, text, from);
}
