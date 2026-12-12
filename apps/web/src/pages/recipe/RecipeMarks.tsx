import type { Recipe } from "@recipeflare/schema";
import { Heart, Star } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { Notice } from "../../ui/Notice";
import { averageWords, formatDay, type Outcome } from "./household";

const STARS = [1, 2, 3, 4, 5] as const;

// Offline a mark cannot be pressed at all; while a change is under way it keeps
// focus, dimmed, and a press is ignored.
const MARK_BUTTON =
  "transition-rf inline-flex size-touch items-center justify-center rounded-md text-ink hover:bg-surface-sunk disabled:cursor-not-allowed disabled:opacity-55 aria-disabled:cursor-wait aria-disabled:opacity-55";

/** How long the arrow keys rest on a star before it is sent, so that moving along sends one change. */
const ARROW_SEND_MS = 700;

/**
 * The asking member's own stars: five buttons in one radio group. Pressing
 * the star that is chosen takes the rating away. The arrow keys move along
 * the stars and choose, as in any radio group; the choice is sent once they
 * rest. While a change is under way the stars keep focus and ignore presses.
 */
function StarRating({
  rating,
  onRate,
  busy,
  offline,
}: {
  rating: number | null;
  onRate: (rating: number | null) => void;
  busy: boolean;
  offline: boolean;
}) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // What is shown: the rating as it stands, or the star the arrows rest on.
  const [shown, setShown] = useState(rating);
  useEffect(() => {
    if (!busy) {
      setShown(rating);
    }
  }, [rating, busy]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const focusable = shown ?? 1;

  const send = (value: number | null) => {
    clearTimeout(timer.current);
    setShown(value);
    onRate(value);
  };

  const onKeyDown = (event: KeyboardEvent, star: number) => {
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
    if (by === undefined || busy) {
      return;
    }
    event.preventDefault();
    const next = Math.min(5, Math.max(1, star + by));
    buttons.current[next - 1]?.focus();
    setShown(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (next !== rating) {
        onRate(next);
      }
    }, ARROW_SEND_MS);
  };

  return (
    <div role="radiogroup" aria-label="Your rating" className="flex">
      {STARS.map((star) => {
        const lit = shown !== null && star <= shown;
        return (
          // biome-ignore lint/a11y/useSemanticElements: a star pressed again clears the rating, which a native radio cannot do
          <button
            key={star}
            ref={(element) => {
              buttons.current[star - 1] = element;
            }}
            type="button"
            role="radio"
            aria-checked={shown === star}
            aria-label={`${star} ${star === 1 ? "star" : "stars"}`}
            tabIndex={star === focusable ? 0 : -1}
            disabled={offline}
            aria-disabled={busy || undefined}
            onClick={() => {
              if (!busy) {
                send(shown === star ? null : star);
              }
            }}
            onKeyDown={(event) => onKeyDown(event, star)}
            className={MARK_BUTTON}
          >
            <Star
              aria-hidden="true"
              size="1.625rem"
              strokeWidth={2}
              fill={lit ? "currentColor" : "none"}
            />
          </button>
        );
      })}
    </div>
  );
}

/** A change to the marks under way, and what went wrong with the last. Shared by the heart and the stars. */
export function useMarkChanges() {
  const [pending, setPending] = useState<"favourite" | "rating" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const run = async (what: "favourite" | "rating", change: () => Promise<Outcome>) => {
    setPending(what);
    setProblem(null);
    const outcome = await change();
    setPending(null);
    if (!outcome.ok) {
      setProblem(outcome.message);
    }
  };
  return { pending, problem, run };
}

export type MarkChanges = ReturnType<typeof useMarkChanges>;

/**
 * The asking member's favourite, at the right of the title on the red rule:
 * an outlined heart, filled when it is one. Its name is "Favourite" and
 * `aria-pressed` says which.
 */
export function FavouriteToggle({
  favourite,
  onFavourite,
  changes,
  offline,
}: {
  favourite: boolean;
  onFavourite: (favourite: boolean) => Promise<Outcome>;
  changes: MarkChanges;
  offline: boolean;
}) {
  const busy = changes.pending === "favourite";
  return (
    <button
      type="button"
      aria-pressed={favourite}
      aria-label="Favourite"
      title="Favourite"
      disabled={offline}
      aria-disabled={busy || undefined}
      aria-busy={busy || undefined}
      onClick={() => {
        if (!busy) {
          void changes.run("favourite", () => onFavourite(!favourite));
        }
      }}
      className={MARK_BUTTON}
    >
      <Heart
        aria-hidden="true"
        size="1.625rem"
        fill={favourite ? "currentColor" : "none"}
        strokeWidth={2}
      />
    </button>
  );
}

/**
 * Under a recipe's title: the asking member's stars, and on a line of its own
 * what the household did with it. The stars are shown only with their
 * handler; the household's line whenever there is something to say. A change
 * that was refused, the heart's included, is said here.
 */
export function RecipeMarks({
  recipe,
  today,
  onRate,
  changes,
  offline = false,
}: {
  recipe: Pick<Recipe, "mine" | "ratings" | "lastMade">;
  today: string;
  onRate?: (rating: number | null) => Promise<Outcome>;
  changes: MarkChanges;
  /** Marks are kept on the server: offline they are shown and cannot be changed. */
  offline?: boolean;
}) {
  const { mine, ratings, lastMade } = recipe;
  const made = lastMade ? formatDay(lastMade, today) : null;
  const household = [
    ratings.average !== null ? `Household ${averageWords(ratings.average, ratings.count)}` : null,
    made
      ? `Last made ${made === "Today" || made === "Yesterday" ? made.toLowerCase() : made}`
      : null,
  ].filter((part): part is string => part !== null);

  if (!onRate && household.length === 0 && !changes.problem) {
    return null;
  }

  return (
    <div className="px-4 pt-2 pb-2" data-testid="recipe-marks">
      {onRate ? (
        <div className="flex flex-wrap items-center gap-x-3">
          <span className="text-sm font-semibold" aria-hidden="true">
            Your rating
          </span>
          <StarRating
            rating={mine.rating}
            busy={changes.pending === "rating"}
            offline={offline}
            onRate={(rating) => void changes.run("rating", () => onRate(rating))}
          />
        </div>
      ) : null}
      {household.length > 0 ? (
        <p className="flex flex-wrap items-center gap-x-1.5 text-sm" data-testid="household-marks">
          {household.map((part, index) => (
            <span key={part} className="inline-flex items-center gap-1 whitespace-nowrap">
              {index === 0 && ratings.average !== null ? (
                <Star
                  aria-hidden="true"
                  size="0.9375rem"
                  fill="currentColor"
                  className="flex-none"
                />
              ) : null}
              {part}
              {index < household.length - 1 ? <span aria-hidden="true"> ·</span> : null}
            </span>
          ))}
        </p>
      ) : null}
      {changes.problem ? (
        <div className="-mx-4 mt-2">
          <Notice problem>{changes.problem}</Notice>
        </div>
      ) : null}
    </div>
  );
}
