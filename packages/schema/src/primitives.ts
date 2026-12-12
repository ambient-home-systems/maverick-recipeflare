import { z } from "zod";

/**
 * Size caps for a recipe. They are part of the schema because the Worker's
 * one-batch save relies on them: see "One-batch recipe save" in
 * docs/implementation-plan.md.
 */
export const LIMITS = {
  titleLength: 200,
  descriptionLength: 2000,
  yieldUnitLength: 60,
  sectionTitleLength: 100,
  ingredientLines: 100,
  ingredientTextLength: 500,
  steps: 100,
  stepTextLength: 4000,
  notes: 20,
  noteTitleLength: 200,
  noteTextLength: 4000,
  organizers: 50,
  nutritionValueLength: 60,
  nameLength: 100,
  urlLength: 2000,
  sourceNameLength: 200,
  /** Photos, card sides and attachments on one recipe. */
  assets: 30,
  /** One uploaded file: 15 MB. */
  uploadBytes: 15 * 1024 * 1024,
  /** Text pasted in to be made into a recipe: far more than any recipe, and still one model call. */
  pastedText: 50_000,
  /** One thing an importer was unsure of, in a sentence. */
  doubtLength: 300,
  /** Photos of one paper card: its front and back, and a second card stapled to it. */
  cardPhotos: 4,
  /** Cards photographed in one sitting, before they are sent. */
  sittingCards: 30,
  /** 99 hours 59 minutes. */
  durationSeconds: 99 * 3600 + 59 * 60,
  /** A comment on a recipe, and the note of one time it was made. */
  commentLength: 2000,
  madeNoteLength: 2000,
  /** The searches one cookbook keeps of each kind: tags, tools, foods. */
  cookbookFilters: 20,
} as const;

/** A UUID in lowercase hyphenated form. Any version is accepted. */
export const Id = z.uuid();
export type Id = z.infer<typeof Id>;

/** ISO 8601 UTC timestamp with milliseconds, as the Worker writes it. */
export const Timestamp = z.iso.datetime();
export type Timestamp = z.infer<typeof Timestamp>;

/** A day as the cook means it, `YYYY-MM-DD`, with no time and no zone. */
export const IsoDay = z.iso.date();
export type IsoDay = z.infer<typeof IsoDay>;

export const Slug = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const DurationSeconds = z.int().min(0).max(LIMITS.durationSeconds);

/** A quantity, a serving count or a yield: any finite number above zero. */
export const PositiveNumber = z.number().positive();

/** A person-entered name: trimmed, not empty. */
export const Name = z.string().trim().min(1).max(LIMITS.nameLength);
