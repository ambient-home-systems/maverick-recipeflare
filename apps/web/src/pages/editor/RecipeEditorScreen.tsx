import { type Asset, newId, type OrganizerKind, type RecipeInput } from "@recipeflare/schema";
import {
  ArrowDown,
  ChevronDown,
  Copy,
  ExternalLink,
  Languages,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button } from "../../ui/Button";
import { DividerBack } from "../../ui/DividerTabs";
import { FieldProblem, Mark, TextArea, TextField } from "../../ui/Field";
import { Notice } from "../../ui/Notice";
import { Page } from "../../ui/Page";
import { SectionHead } from "../../ui/SectionHead";
import { Sheet } from "../../ui/Sheet";
import type { Stock } from "../../ui/stock";
import { PhotoViewer, type ViewerPhoto } from "../recipe/PhotoViewer";
import {
  checkEditorValue,
  type Duration,
  type EditorLists,
  type EditorValue,
  isDirty,
  type LineParser,
  type LineReader,
  lineLabel,
  NUTRITION_FIELDS,
  stepReader,
} from "./editorState";
import { IngredientList } from "./IngredientList";
import { NamedSites, type SiteOutcome } from "./NamedSites";
import { OrganizerFields } from "./OrganizerFields";
import { type FileGroup, PhotoFields } from "./PhotoFields";
import { SMALL_BUTTON } from "./rowParts";
import { StepList } from "./StepList";

/** What an import found, for the cook to check before anything is saved. */
export type Review = {
  /** Where it came from, in a few words: "recipes.example.com". */
  from: string;
  /**
   * Which parts of the source the draft was written from, when there are
   * several to say: "its post text and what was said in it", for a video.
   */
  fromParts?: string;
  /**
   * True when a model wrote the steps in its own words from what a video said,
   * rather than copying them (Phase 3 plan, decision 15). The screen says so.
   */
  stepsWritten?: boolean;
  sourceUrl?: string;
  /**
   * What needs attention, in plain sentences: "No steps were found". `field`
   * says where it is: a part ("steps") or a row ("row:<id>"), so pressing the
   * sentence goes there.
   */
  attention: { text: string; field?: string }[];
  /** Ingredient lines and steps to look at, by ID. */
  flaggedRows: string[];
  /** Parts of the recipe to look at: "title", "description", "ingredients", "steps". */
  flaggedParts: string[];
  /** True when an AI model wrote the draft, not the source's own structured data. The screen says so. */
  byAi?: boolean;
  /**
   * True when nothing was read at all: the import failed, and the recipe is
   * typed in from what was sent, shown as the original. The screen says so,
   * and does not list an empty recipe's gaps as things to check.
   */
  byHand?: boolean;
  /**
   * Set when no recipe could be read and the import is a bookmark: a video's
   * title, link and picture. `note` says why, in the importer's words. The
   * screen says so, and lists nothing to check.
   */
  bookmark?: { note: string };
  /** What the link to the source is called: "Open the video". Left out, "Open the page". */
  openLabel?: string;
  /**
   * The websites the source names, offered as imports of their own, and how
   * to start one. Left out, nothing is offered.
   */
  namedSites?: { sites: string[]; onImport: (url: string) => Promise<SiteOutcome> };
  /**
   * What Save says when saving leads on to the next import waiting for review,
   * so that a sitting of cards is not a trip to the list for each: "Save and
   * next card". Left out, Save says "Save recipe".
   */
  saveLabel?: string;
  suggestions?: Partial<Record<OrganizerKind, string[]>>;
  /** The household's own organizers that a model suggested, by ID. Offered, never chosen for the cook. */
  offered?: Partial<Record<OrganizerKind, string[]>>;
  /**
   * Sends the draft to be translated into English. Given only when the draft
   * is not in English; without it review does not offer to.
   */
  onTranslate?: () => void;
  /** A recipe the household already has from the same link. */
  duplicate?: { title: string; onOpen: () => void };
  /**
   * What the draft was read from, to check it against. For a link this is the
   * page's picture; for pasted text, the text; for a photographed card, its photos.
   * A video's words come in `parts`, each under the heading of where it was
   * read: the post text, the captions, what was said, the words on screen.
   */
  original?: {
    title: string;
    photos: ViewerPhoto[];
    caption: string;
    text?: string;
    parts?: { label: string; text: string }[];
  };
};

type RecipeEditorScreenProps = {
  mode: "new" | "edit" | "review";
  initial: EditorValue;
  lists: EditorLists;
  parse: LineParser;
  /** Asks a model to read an ingredient line the rules could not. Without it no line offers to. */
  onReadLine?: LineReader;
  stockFor: (categoryId: string) => Stock;
  photoUrl: (asset: Asset) => string | undefined;
  /** Adds photos or attachments from the device. Without it the editor has no section for them. */
  onAddPhotos?: (group: FileGroup, files: File[]) => Asset[];
  onCreateUnit: (name: string) => string;
  onCreateOrganizer: (kind: OrganizerKind, name: string) => string;
  /**
   * Called with a recipe the shared schema accepts, once any new foods have
   * been confirmed. `newFoodByLine` says which ingredient line, by its ID, is
   * waiting for which of the new foods.
   */
  onSave: (
    input: RecipeInput,
    newFoods: string[],
    assets: Asset[],
    newFoodByLine: Record<string, string>,
  ) => void;
  /**
   * Leaves the editor without saving, once the cook has agreed to. In review
   * the editor's own button means discarding the import; when the page asked
   * (`asking`), it means leaving it for later.
   */
  onLeave: () => void;
  /** Where the way back leads, in a few words: the recipe's title, or "All recipes". */
  backLabel: string;
  /** Called when the cook chooses to stay after being asked about leaving. */
  onStay?: () => void;
  /** Told whenever the editor starts or stops holding unsaved changes. */
  onDirtyChange?: (dirty: boolean) => void;
  /** True while a save is on its way. */
  saving?: boolean;
  /** Why the last save did not go through, in a sentence. What was typed is still here. */
  saveProblem?: string;
  /** True when the save was refused because another device saved the recipe first. */
  conflict?: boolean;
  onConflict?: (choice: "reload" | "overwrite" | "keep-editing") => void;
  /** Shows problems before the first save is tried. For drawing the state in the mock. */
  showProblems?: boolean;
  /**
   * Opens the "leave without saving" question. The page sets it when the cook
   * tries to go elsewhere with unsaved changes; the mock sets it to draw the state.
   */
  asking?: boolean;
  review?: Review;
};

/** A box of words as they were read, to check the recipe against. */
const ORIGINAL_TEXT =
  "rounded-sm border border-rule bg-surface-sunk px-3 py-2 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]";

const TITLES = { new: "New recipe", edit: "Edit recipe", review: "Review import" };

/** The question asked before the editor is left with something unsaved, by what would be lost. */
const LEAVE_WORDS = {
  new: {
    title: "Leave without saving?",
    text: "This recipe has not been saved. What you have typed will be lost.",
    confirm: "Discard changes",
  },
  edit: {
    title: "Leave without saving?",
    text: "Your changes have not been saved and will be lost. The recipe stays as it was.",
    confirm: "Discard changes",
  },
  discard: {
    title: "Discard this import?",
    text: "What was read from the page will be thrown away. Nothing has been saved as a recipe.",
    confirm: "Discard import",
  },
  later: {
    title: "Leave this review?",
    text: "Your corrections have not been saved and will be lost. The import stays in the list, as it was read from the page.",
    confirm: "Leave",
  },
};

/** A row in a summary that goes to what it names when pressed. */
const JUMP =
  "transition-rf flex min-h-touch w-full items-center gap-2 px-4 py-2 text-left text-base hover:bg-surface-sunk";

const FIELD_NAMES: Record<string, string> = {
  title: "Title",
  description: "Description",
  sourceName: "From",
  sourceUrl: "Link",
  servings: "Serves",
  yield: "Makes",
  prep: "Prep time",
  cook: "Cook time",
  total: "Total time",
  ingredients: "Ingredients",
  steps: "Steps",
  notes: "Notes",
  organizers: "Filed under",
};

/** Problem keys in the order their fields come down the page, so the summary reads top to bottom. */
function inPageOrder(keys: string[], value: EditorValue): string[] {
  const rows = (list: { id: string }[]) => list.map((row) => `row:${row.id}`);
  const order = [
    "title",
    "description",
    "sourceName",
    "sourceUrl",
    "prep",
    "cook",
    "total",
    "servings",
    "yield",
    "ingredients",
    ...rows(value.ingredients),
    "steps",
    ...rows(value.steps),
    "notes",
    ...rows(value.notes),
    ...NUTRITION_FIELDS.map(([name]) => `nutrition.${name}`),
    "organizers",
  ];
  const place = (key: string) => {
    const at = order.indexOf(key);
    return at === -1 ? order.length : at;
  };
  return [...keys].sort((a, b) => place(a) - place(b));
}

/** What a problem's key is called in the summary: the field's label, or the row's own words. */
function problemLabel(key: string, value: EditorValue): string {
  if (key.startsWith("nutrition.")) {
    const field = NUTRITION_FIELDS.find(([name]) => `nutrition.${name}` === key);
    return field ? field[1] : "Nutrition";
  }
  if (key.startsWith("row:")) {
    const id = key.slice(4);
    const row = [...value.ingredients, ...value.steps].find((other) => other.id === id);
    if (row?.kind === "divider") {
      return "A section title";
    }
    if (row?.kind === "line") {
      return row.text || "An ingredient";
    }
    return row?.kind === "step" ? "A step" : "A note";
  }
  return FIELD_NAMES[key] ?? "The recipe";
}

function DurationField({
  label,
  value,
  onChange,
  error,
  anchor,
}: {
  label: string;
  value: Duration;
  onChange: (value: Duration) => void;
  error?: string;
  /** The key a summary of problems uses to find this field. */
  anchor?: string;
}) {
  const box =
    "min-h-touch w-16 rounded-md border border-rule-strong bg-surface px-3 text-base text-ink";
  return (
    <fieldset className="min-w-0" data-field={anchor}>
      <legend className="mb-1 text-sm font-semibold">{label}</legend>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          aria-label={`${label}, hours`}
          aria-invalid={error ? true : undefined}
          value={value.hours}
          onChange={(event) => onChange({ ...value, hours: event.target.value })}
          className={box}
        />
        <span aria-hidden="true">hr</span>
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          aria-label={`${label}, minutes`}
          aria-invalid={error ? true : undefined}
          value={value.minutes}
          onChange={(event) => onChange({ ...value, minutes: event.target.value })}
          className={box}
        />
        <span aria-hidden="true">min</span>
      </div>
      {error ? <FieldProblem>{error}</FieldProblem> : null}
    </fieldset>
  );
}

/**
 * The recipe editor: one long card in the recipe view's own order, so editing
 * is the recipe made changeable. It is used to type a new recipe, to change a
 * saved one, and to review what an import found. The screen is given its
 * starting value and its lists; it saves nothing itself.
 */
export function RecipeEditorScreen({
  mode,
  initial,
  lists,
  parse,
  onReadLine,
  stockFor,
  photoUrl,
  onAddPhotos,
  onCreateUnit,
  onCreateOrganizer,
  onSave,
  onLeave,
  onStay,
  onDirtyChange,
  backLabel,
  saving = false,
  saveProblem,
  conflict = false,
  onConflict,
  showProblems = false,
  asking = false,
  review,
}: RecipeEditorScreenProps) {
  const [value, setValue] = useState(initial);
  const [tried, setTried] = useState(showProblems);
  // "asked" is the page's question, about leaving some other way than the editor's own button.
  const [leaving, setLeaving] = useState<false | "own" | "asked">(asking ? "asked" : false);
  const [confirmFoods, setConfirmFoods] = useState<string[] | null>(null);
  const [pane, setPane] = useState<"recipe" | "original">("recipe");
  const [viewing, setViewing] = useState<number | null>(null);
  const summary = useRef<HTMLDivElement>(null);
  const paneSwitch = useRef<HTMLDivElement>(null);
  const paneScroll = useRef<{ recipe?: number; original?: number }>({});

  /**
   * Goes to a field or a row by its key, opens what hides it, and puts the
   * keyboard there. A long form is no place to hunt for "marked below".
   */
  const jump = (key: string) => {
    setPane("recipe");
    requestAnimationFrame(() => {
      const target = document.querySelector<HTMLElement>(`[data-field="${key}"]`);
      if (!target) {
        return;
      }
      target.closest("details")?.setAttribute("open", "");
      target.scrollIntoView?.({ block: "center" });
      const control =
        target.querySelector<HTMLElement>("[data-jump]") ??
        target.querySelector<HTMLElement>("input, textarea, select, button, summary");
      control?.focus({ preventScroll: true });
    });
  };

  /** Switches between the recipe and the original, and returns each to where it was left. */
  const showPane = (next: "recipe" | "original") => {
    paneScroll.current[pane] = window.scrollY;
    setPane(next);
    requestAnimationFrame(() => {
      const saved = paneScroll.current[next];
      const top = paneSwitch.current
        ? paneSwitch.current.getBoundingClientRect().top + window.scrollY
        : 0;
      window.scrollTo?.(0, Math.max(saved ?? top, Math.min(top, window.scrollY)));
    });
  };

  const set = <K extends keyof EditorValue>(key: K, next: EditorValue[K]) =>
    setValue((now) => ({ ...now, [key]: next }));

  // Problems are shown once a save has been tried, and then follow the typing so they clear as they are fixed.
  const checked = checkEditorValue(value);
  const errors = tried ? checked.errors : {};
  const problemCount = Object.keys(errors).length;

  const save = (foodsConfirmed = false) => {
    setTried(true);
    if (!checked.input) {
      summary.current?.focus();
      summary.current?.scrollIntoView?.({ block: "center" });
      return;
    }
    if (checked.newFoods.length > 0 && !foodsConfirmed) {
      setConfirmFoods(checked.newFoods);
      return;
    }
    setConfirmFoods(null);
    onSave(checked.input, checked.newFoods, value.assets, checked.newFoodByLine);
  };

  // The page asks when the cook is leaving some other way: the navigation, the back button.
  useEffect(() => {
    if (asking) {
      setLeaving("asked");
    }
  }, [asking]);

  const dirty = isDirty(value, initial);
  const tellDirty = useRef(onDirtyChange);
  tellDirty.current = onDirtyChange;
  useEffect(() => {
    tellDirty.current?.(dirty);
  }, [dirty]);

  const stay = () => {
    setLeaving(false);
    onStay?.();
  };

  const leave = () => {
    // A review always asks: discarding an import cannot be undone.
    if (mode === "review" || dirty) {
      setLeaving("own");
    } else {
      onLeave();
    }
  };

  // Going elsewhere from a review does not discard the import: it waits in the list.
  // The words are those of the question last asked, so they do not change as the sheet closes.
  const asked = useRef<keyof typeof LEAVE_WORDS>(mode === "review" ? "discard" : mode);
  if (leaving !== false) {
    asked.current = mode === "review" ? (leaving === "asked" ? "later" : "discard") : mode;
  }
  const leaveKind = asked.current;

  const flaggedPart = (part: string) => review?.flaggedParts.includes(part) ?? false;
  const original = review?.original;

  const form: ReactNode = (
    <>
      <div className="grid gap-4 px-4 py-4">
        <TextField
          label="Title"
          anchor="title"
          value={value.title}
          error={errors.title}
          flagged={flaggedPart("title")}
          onChange={(title) => set("title", title)}
        />
        <TextArea
          label="Description"
          anchor="description"
          value={value.description}
          error={errors.description}
          flagged={flaggedPart("description")}
          onChange={(description) => set("description", description)}
        />
        <div className="grid gap-4 md:grid-cols-2">
          <TextField
            label="From"
            anchor="sourceName"
            value={value.sourceName}
            error={errors.sourceName}
            hint="A person, a cookbook, an account."
            onChange={(sourceName) => set("sourceName", sourceName)}
          />
          <TextField
            label="Link"
            anchor="sourceUrl"
            type="url"
            inputMode="url"
            value={value.sourceUrl}
            error={errors.sourceUrl}
            onChange={(sourceUrl) => set("sourceUrl", sourceUrl)}
          />
        </div>
      </div>

      {onAddPhotos ? (
        <>
          <SectionHead title="Photos and files" />
          <PhotoFields
            assets={value.assets}
            onChange={(assets) => set("assets", assets)}
            photoUrl={photoUrl}
            onAddPhotos={onAddPhotos}
          />
        </>
      ) : null}

      <SectionHead title="Times and amounts" />
      <div className="grid gap-4 px-4 py-4">
        {/* As many across as have room for both boxes and their units: one on a phone, two on a tablet. */}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-4">
          <DurationField
            label="Prep time"
            anchor="prep"
            value={value.prep}
            error={errors.prep ?? errors.prepTimeSeconds}
            onChange={(prep) => set("prep", prep)}
          />
          <DurationField
            label="Cook time"
            anchor="cook"
            value={value.cook}
            error={errors.cook ?? errors.cookTimeSeconds}
            onChange={(cook) => set("cook", cook)}
          />
          <DurationField
            label="Total time"
            anchor="total"
            value={value.total}
            error={errors.total ?? errors.totalTimeSeconds}
            onChange={(total) => set("total", total)}
          />
        </div>
        <p className="-mt-2 text-sm">Leave the total empty to show prep and cook added together.</p>
        {/* Short boxes for the numbers; what the yield is made of takes the rest, or its own line when text is large. */}
        <div className="flex flex-wrap gap-x-3 gap-y-4">
          <TextField
            className="w-[6.5rem]"
            label="Serves"
            anchor="servings"
            inputMode="decimal"
            invalid={Boolean(errors.servings)}
            value={value.servings}
            onChange={(servings) => set("servings", servings)}
          />
          <TextField
            className="w-[6.5rem]"
            label="Makes"
            anchor="yield"
            inputMode="decimal"
            invalid={Boolean(errors.yield)}
            value={value.yieldQuantity}
            onChange={(yieldQuantity) => set("yieldQuantity", yieldQuantity)}
          />
          {/* A problem with either number sits directly under the two boxes, across the row. */}
          {errors.servings ? (
            <div className="-mt-2.5 basis-full">
              <FieldProblem>Serves: {errors.servings}</FieldProblem>
            </div>
          ) : null}
          {errors.yield ? (
            <div className="-mt-2.5 basis-full">
              <FieldProblem>Makes: {errors.yield}</FieldProblem>
            </div>
          ) : null}
          <TextField
            className="min-w-[min(100%,10rem)] flex-1"
            label="Of what"
            value={value.yieldUnit}
            hint="Such as cookies, or 9-inch pie."
            onChange={(yieldUnit) => set("yieldUnit", yieldUnit)}
          />
        </div>
      </div>

      <div data-field="ingredients">
        <SectionHead title="Ingredients">
          {flaggedPart("ingredients") ? <Mark>check</Mark> : null}
        </SectionHead>
        {errors.ingredients ? (
          <div className="border-t border-rule px-4 py-2">
            <FieldProblem>{errors.ingredients}</FieldProblem>
          </div>
        ) : null}
        <IngredientList
          rows={value.ingredients}
          onChange={(ingredients) => set("ingredients", ingredients)}
          lists={lists}
          parse={parse}
          errors={errors}
          flagged={review?.flaggedRows}
          onCreateUnit={onCreateUnit}
          readLine={onReadLine}
        />
      </div>

      <div data-field="steps">
        <SectionHead title="Steps">{flaggedPart("steps") ? <Mark>check</Mark> : null}</SectionHead>
        {errors.steps ? (
          <div className="border-t border-rule px-4 py-2">
            <FieldProblem>{errors.steps}</FieldProblem>
          </div>
        ) : null}
        <StepList
          rows={value.steps}
          onChange={(steps) => set("steps", steps)}
          errors={errors}
          flagged={review?.flaggedRows}
          lines={value.ingredients.flatMap((row) =>
            row.kind === "line"
              ? [{ id: row.id, label: lineLabel(row, lists), text: row.text.trim() }]
              : [],
          )}
          readStep={stepReader(value.ingredients, lists)}
        />
      </div>

      <SectionHead title="Notes" />
      <ul aria-label="Notes">
        {value.notes.map((note, index) => (
          <li
            key={note.id}
            data-field={`row:${note.id}`}
            className="grid gap-3 border-t border-rule px-4 py-3"
          >
            <TextField
              label={`Note ${index + 1}, title`}
              value={note.title}
              hint="Optional: Make ahead, Freezing, Written on the back."
              onChange={(title) =>
                set(
                  "notes",
                  value.notes.map((other) => (other.id === note.id ? { ...other, title } : other)),
                )
              }
            />
            <TextArea
              label={`Note ${index + 1}`}
              rows={2}
              value={note.text}
              error={errors[`row:${note.id}`]}
              onChange={(text) =>
                set(
                  "notes",
                  value.notes.map((other) => (other.id === note.id ? { ...other, text } : other)),
                )
              }
            />
            <div>
              <button
                type="button"
                className={SMALL_BUTTON}
                onClick={() =>
                  set(
                    "notes",
                    value.notes.filter((other) => other.id !== note.id),
                  )
                }
              >
                <Trash2 aria-hidden="true" size="1.125rem" />
                Delete note {index + 1}
              </button>
            </div>
          </li>
        ))}
      </ul>
      <div className="border-t border-rule px-4 py-3">
        <button
          type="button"
          className={SMALL_BUTTON}
          onClick={() => set("notes", [...value.notes, { id: newId(), title: "", text: "" }])}
        >
          <Plus aria-hidden="true" size="1.125rem" />
          Add a note
        </button>
      </div>

      <details className="group border-t border-rule">
        <summary className="transition-rf flex min-h-touch cursor-pointer list-none items-center justify-between gap-3 bg-surface-sunk px-4 text-lg font-bold hover:bg-surface [&::-webkit-details-marker]:hidden">
          Nutrition
          <ChevronDown
            aria-hidden="true"
            size="1.25rem"
            className="transition-rf group-open:rotate-180"
          />
        </summary>
        {/* As many columns as fit: two on a phone, one when the text is very large. */}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-x-3 gap-y-3 px-4 py-4">
          <p className="col-span-full text-sm">
            Written as printed, with the unit: 320, 12 g, 480 mg. Leave empty what the recipe does
            not say.
          </p>
          {NUTRITION_FIELDS.map(([key, label]) => (
            <TextField
              key={key}
              label={label}
              anchor={`nutrition.${key}`}
              value={value.nutrition[key]}
              error={errors[`nutrition.${key}`]}
              onChange={(text) => set("nutrition", { ...value.nutrition, [key]: text })}
            />
          ))}
        </div>
      </details>

      <div data-field="organizers">
        <SectionHead title="Filed under" />
        <OrganizerFields
          organizers={lists.organizers}
          ids={{ category: value.categoryIds, tag: value.tagIds, tool: value.toolIds }}
          onChange={(kind, ids) =>
            set(kind === "category" ? "categoryIds" : kind === "tag" ? "tagIds" : "toolIds", ids)
          }
          stockFor={stockFor}
          onCreate={onCreateOrganizer}
          suggestions={review?.suggestions}
          offeredOwn={review?.offered}
          error={errors.organizers}
        />
      </div>
    </>
  );

  return (
    <>
      <DividerBack label={backLabel} onBack={leave} />
      <Page joined title={TITLES[mode]}>
        {saveProblem ? <Notice problem>{saveProblem}</Notice> : null}
        {/* Problems are announced together, once, when a save is refused. */}
        <div ref={summary} tabIndex={-1} className="outline-none">
          {problemCount > 0 ? (
            <>
              <Notice problem>
                {problemCount === 1
                  ? "One thing needs fixing before this can be saved. Press it to go there."
                  : `${problemCount} things need fixing before this can be saved. Press one to go there.`}
              </Notice>
              <ul aria-label="What needs fixing">
                {inPageOrder(Object.keys(errors), value).map((key) => (
                  <li key={key} className="border-b border-rule">
                    <button type="button" className={JUMP} onClick={() => jump(key)}>
                      <span className="min-w-0 flex-1">
                        <span className="font-semibold">{problemLabel(key, value)}:</span>{" "}
                        {errors[key]}
                      </span>
                      <ArrowDown aria-hidden="true" size="1.125rem" className="flex-none" />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>

        {review ? (
          <div className="border-b border-rule px-4 py-4">
            {review.bookmark ? (
              <p className="[overflow-wrap:anywhere]">
                No recipe could be read from <span className="font-semibold">{review.from}</span>.{" "}
                {review.bookmark.note} Save it to keep its title, link and picture; the recipe can
                be added now or later.
              </p>
            ) : review.byHand ? (
              <p className="[overflow-wrap:anywhere]">
                Nothing was read from <span className="font-semibold">{review.from}</span>. Type the
                recipe in from the original; it stays with the recipe. Nothing is saved until you
                press Save recipe.
              </p>
            ) : (
              <p className="[overflow-wrap:anywhere]">
                {review.byAi ? "Written up by AI from " : "Read from "}
                <span className="font-semibold">{review.from}</span>
                {review.fromParts ? `: ${review.fromParts}` : ""}.
                {review.stepsWritten
                  ? " The steps are in its own words, from what was said: check them against the video."
                  : review.byAi
                    ? " Check it against the original: it can misread."
                    : ""}{" "}
                Nothing is saved until you press Save recipe.
              </p>
            )}
            {review.sourceUrl ? (
              <a
                href={review.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-touch items-center gap-1.5 font-semibold"
              >
                {review.openLabel ?? "Open the page"}
                <ExternalLink aria-hidden="true" size="1rem" />
                <span className="sr-only">(in a new tab)</span>
              </a>
            ) : null}
            {review.attention.length > 0 ? (
              <>
                <h2 className="mt-2 font-bold">
                  {review.attention.length === 1
                    ? "One thing to check"
                    : `${review.attention.length} things to check`}
                </h2>
                <ul className="-mx-4 mt-1 border-t border-rule">
                  {review.attention.map((item) => (
                    <li key={item.text} className="border-b border-rule">
                      {item.field ? (
                        <button
                          type="button"
                          className={JUMP}
                          onClick={() => jump(item.field as string)}
                        >
                          <span className="min-w-0 flex-1">{item.text}</span>
                          <ArrowDown aria-hidden="true" size="1.125rem" className="flex-none" />
                        </button>
                      ) : (
                        <span className="block px-4 py-2.5">{item.text}</span>
                      )}
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-sm">
                  Press one to go to it. Each is marked <Mark>check</Mark> where it is, and none of
                  them stops you saving.
                </p>
              </>
            ) : null}
          </div>
        ) : null}

        {review?.namedSites && review.namedSites.sites.length > 0 ? (
          <NamedSites
            sites={review.namedSites.sites}
            onImport={review.namedSites.onImport}
            leading={review.bookmark !== undefined}
          />
        ) : null}

        {review?.duplicate ? (
          <Notice icon={<Copy aria-hidden="true" size="1.125rem" className="flex-none" />}>
            You already have a recipe from this link. This one can still be saved.
            <button
              type="button"
              onClick={review.duplicate.onOpen}
              className="mt-1 flex min-h-touch items-center text-left font-bold underline"
            >
              {review.duplicate.title}
            </button>
          </Notice>
        ) : null}

        {review?.onTranslate ? (
          <Notice icon={<Languages aria-hidden="true" size="1.125rem" className="flex-none" />}>
            This recipe does not look to be in English. An AI model can translate it. The words as
            written are kept as a note on the recipe; anything changed here so far is not.
            <button
              type="button"
              disabled={saving}
              onClick={review.onTranslate}
              className="mt-1 flex min-h-touch items-center text-left font-bold underline disabled:no-underline"
            >
              Translate into English
            </button>
          </Notice>
        ) : null}

        {original ? (
          <div className="@container">
            {/* On a phone the original and the recipe take turns; on a wide card they sit side by side. */}
            <div
              ref={paneSwitch}
              className="sticky top-0 z-[4] border-b border-rule bg-surface px-4 py-2 @[44rem]:hidden"
            >
              <fieldset className="flex w-full min-w-0 items-center gap-1 rounded-md border border-rule-strong bg-surface p-1">
                <legend className="sr-only">Show</legend>
                {(["recipe", "original"] as const).map((option) => (
                  <label
                    key={option}
                    className={`transition-rf grid min-h-touch min-w-0 flex-1 cursor-pointer place-items-center rounded-sm px-2 text-base font-semibold [overflow-wrap:anywhere] has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-focus ${
                      pane === option
                        ? "bg-primary text-on-primary"
                        : "text-ink hover:bg-surface-sunk"
                    }`}
                  >
                    <input
                      type="radio"
                      name="pane"
                      value={option}
                      checked={pane === option}
                      onChange={() => showPane(option)}
                      className="sr-only"
                    />
                    {option === "recipe" ? "Recipe" : original.title}
                  </label>
                ))}
              </fieldset>
            </div>
            <div className="@[44rem]:grid @[44rem]:grid-cols-[20rem_minmax(0,1fr)]">
              <aside
                aria-label={original.title}
                className={`${pane === "original" ? "block" : "hidden"} px-4 py-4 @[44rem]:block @[44rem]:border-r @[44rem]:border-rule`}
              >
                {/* Beside the recipe it stays in view, and a long original scrolls inside it. */}
                <div
                  // biome-ignore lint/a11y/noNoninteractiveTabindex: a box that scrolls must be reachable by keyboard
                  tabIndex={0}
                  className="@[44rem]:sticky @[44rem]:top-4 @[44rem]:max-h-[calc(100dvh-var(--rf-nav-height)-6rem)] @[44rem]:overflow-y-auto"
                >
                  <h2 className="font-bold">{original.title}</h2>
                  <p className="text-sm">{original.caption}</p>
                  {original.text ? (
                    <p data-original-text className={`${ORIGINAL_TEXT} mt-3`}>
                      {original.text}
                    </p>
                  ) : null}
                  {original.parts?.map((part) => (
                    <section key={part.label} className="mt-3">
                      <h3 className="text-sm font-bold">{part.label}</h3>
                      <p data-original-text className={`${ORIGINAL_TEXT} mt-1`}>
                        {part.text}
                      </p>
                    </section>
                  ))}
                  <ul className="mt-3 grid gap-3">
                    {original.photos.map((photo, index) => (
                      <li key={photo.id}>
                        <button
                          type="button"
                          onClick={() => setViewing(index)}
                          aria-label={`${photo.alt}. Open it full screen`}
                          className="block w-full rounded-sm"
                        >
                          <img
                            src={photo.url}
                            alt=""
                            className="transition-rf w-full rounded-sm border border-rule bg-skeleton hover:border-rule-strong"
                          />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              </aside>
              <div className={`${pane === "recipe" ? "block" : "hidden"} min-w-0 @[44rem]:block`}>
                {form}
              </div>
            </div>
          </div>
        ) : (
          form
        )}

        <div className="bottom-[var(--rf-nav-height)] z-[5] flex flex-wrap gap-2 border-t border-rule-strong bg-surface px-4 py-2.5 [@media(min-height:36rem)]:sticky">
          <Button
            className="flex-1 md:flex-none md:px-10"
            icon={<Save aria-hidden="true" size="1.25rem" />}
            busy={saving}
            onClick={() => save()}
          >
            {mode === "review" ? (review?.saveLabel ?? "Save recipe") : "Save"}
          </Button>
          <Button variant="quiet" disabled={saving} onClick={leave}>
            {mode === "review" ? "Discard" : "Cancel"}
          </Button>
        </div>
      </Page>

      <Sheet
        open={leaving !== false}
        onClose={stay}
        title={LEAVE_WORDS[leaveKind].title}
        footer={
          <>
            <Button variant="quiet" onClick={stay}>
              Keep editing
            </Button>
            <Button
              icon={
                leaveKind === "later" ? undefined : <Trash2 aria-hidden="true" size="1.25rem" />
              }
              onClick={() => {
                setLeaving(false);
                onLeave();
              }}
            >
              {LEAVE_WORDS[leaveKind].confirm}
            </Button>
          </>
        }
      >
        <p className="px-4 py-4">{LEAVE_WORDS[leaveKind].text}</p>
      </Sheet>

      <Sheet
        open={confirmFoods !== null}
        onClose={() => setConfirmFoods(null)}
        title={
          confirmFoods?.length === 1 ? "Add 1 food?" : `Add ${confirmFoods?.length ?? 0} foods?`
        }
        footer={
          <>
            <Button variant="quiet" onClick={() => setConfirmFoods(null)}>
              Go back
            </Button>
            <Button onClick={() => save(true)}>
              {confirmFoods?.length === 1 ? "Add it and save" : "Add them and save"}
            </Button>
          </>
        }
      >
        <div className="px-4 py-4">
          <p>
            Saving adds {confirmFoods?.length === 1 ? "this" : "these"} to your foods, because{" "}
            {confirmFoods?.length === 1 ? "it is" : "they are"} not there yet:
          </p>
          <ul className="mt-2 list-disc pl-5 font-semibold">
            {confirmFoods?.map((food) => (
              <li key={food}>{food}</li>
            ))}
          </ul>
          <p className="mt-2 text-sm">
            {confirmFoods?.length === 1
              ? "If it is a food you already have under another name, go back and choose it on its line."
              : "If one is a food you already have under another name, go back and choose it on its line."}
          </p>
        </div>
      </Sheet>

      <Sheet
        open={conflict}
        onClose={() => onConflict?.("keep-editing")}
        title="Changed on another device"
        footer={
          <>
            <Button variant="quiet" onClick={() => onConflict?.("reload")}>
              Reload it
            </Button>
            <Button onClick={() => onConflict?.("overwrite")}>Save over it</Button>
          </>
        }
      >
        <div className="px-4 py-4">
          <p>
            This recipe was saved somewhere else while you were editing it, so your copy was not
            saved.
          </p>
          <ul className="mt-2 list-disc pl-5">
            <li>
              <span className="font-semibold">Reload it</span> shows the other version. Your changes
              here are lost.
            </li>
            <li>
              <span className="font-semibold">Save over it</span> keeps yours. The other changes are
              lost.
            </li>
          </ul>
          <p className="mt-2 text-sm">Close this to keep editing without doing either yet.</p>
        </div>
      </Sheet>

      <PhotoViewer
        title={original?.title ?? ""}
        photos={original?.photos ?? []}
        index={viewing}
        onIndex={setViewing}
        onClose={() => setViewing(null)}
      />
    </>
  );
}
