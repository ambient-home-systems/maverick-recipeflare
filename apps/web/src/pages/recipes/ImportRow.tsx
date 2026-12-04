import type { ImportJob, VideoPlatform } from "@recipeflare/schema";
import {
  Camera,
  Clapperboard,
  ClipboardPaste,
  Link2,
  LoaderCircle,
  PencilLine,
  RotateCw,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { Button } from "../../ui/Button";

/** What went wrong, in plain words, and what to try. Anything else shows the job's own message. */
const FAILURES: Record<string, string> = {
  retries_exhausted: "The site could not be reached. Check the link, or try again later.",
  blocked:
    "The site does not let apps read its pages. On a computer, the bookmark on the Add page sends it from your browser. Otherwise it is best typed in.",
  no_recipe:
    "Nothing could be read from that page. If it shows a recipe, copy its text and use Paste text on the Add page.",
  too_thin: "There was not enough there to make a recipe from.",
  unreadable:
    "Nothing could be read from the photo. Type it in from the photo, or remove this and photograph the card again, sharper and in better light.",
  not_queued: "The import could not be started. Try again.",
  ai_limit: "Today's allowance for importing with AI is used up. Try again tomorrow.",
  ai_unavailable: "The AI that reads recipes could not be reached. Try again later.",
  ai_answer: "The AI could not make a recipe of this. Trying again sometimes works.",
  ai_setup: "Importing with AI is not working. Whoever looks after the app can check it.",
  unsupported: "This kind of import is not available yet.",
};

/** Each platform a video can be on, by its own name. */
export const PLATFORMS: Record<VideoPlatform, string> = {
  tiktok: "TikTok",
  instagram: "Instagram",
  youtube: "YouTube",
  facebook: "Facebook",
};

/** "a" or "an", for the word that follows: "an Instagram video". */
export const articleFor = (word: string) => (/^[aeiou]/i.test(word) ? "an" : "a");

/** Where an import came from, in a word or two: the site a link points at, without the "www", or "pasted text". */
export function importHost(
  job: Pick<ImportJob, "sourceUrl" | "kind" | "card" | "platform">,
): string {
  if (job.kind === "text") {
    return "pasted text";
  }
  if (job.kind === "video") {
    return job.platform
      ? `${articleFor(PLATFORMS[job.platform])} ${PLATFORMS[job.platform]} video`
      : "a video";
  }
  if (job.kind === "photo") {
    return job.card ? `a photo of card ${job.card}` : "a photo of a card";
  }
  try {
    return new URL(job.sourceUrl ?? "").hostname.replace(/^www\./, "");
  } catch {
    return "a link";
  }
}

/** Why a failed import failed, and what to try. */
export function importFailure(job: Pick<ImportJob, "error">): string {
  return FAILURES[job.error?.code ?? ""] ?? job.error?.message ?? "The import did not work.";
}

/** A few words saying where an import has got to. */
export function importStatus(job: ImportJob): string {
  switch (job.status) {
    case "queued":
      // One sent back from review has started long ago; it waits for its translation.
      return job.stage === "translate" ? "Waiting to be translated" : "Waiting to start";
    case "running":
      // A link is read as the page states it, and a card by a model that reads
      // its photos. Then, for a card and for text, a model writes the recipe up.
      if (job.stage === "translate") {
        return "Translating it";
      }
      if (job.kind === "text" || job.stage === "build" || job.stage === "details") {
        return "Writing it up";
      }
      if (job.kind === "video") {
        // A video is fetched, listened to a piece at a time, and its pictures read.
        if (job.stage === "download") {
          return "Fetching the video";
        }
        if (job.stage?.startsWith("listen:")) {
          return "Listening to the video";
        }
        if (job.stage === "frames") {
          return "Reading the words on screen";
        }
        return "Reading the post";
      }
      return job.kind === "photo" ? "Reading the card" : "Reading the page";
    case "needs_review":
      // One that failed and was handed over has nothing to review: it is typed in from what was sent.
      return job.result?.readBy === "hand" ? "Ready to type in" : "Ready to review";
    case "failed":
      return "Could not import";
    case "cancelled":
      return "Cancelled";
    case "completed":
      return "Saved";
    case "compared":
      // A comparison is never in this list; the report shows it.
      return "Compared";
  }
}

/**
 * An import, from a link, a video, pasted text or a photographed card, shown above the
 * recipes until a person has dealt with it. It is not a recipe yet: it has no category colour
 * and does not open one.
 */
export function ImportRow({
  job,
  onReview,
  onRetry,
  onTypeIn,
  onRemove,
}: {
  job: ImportJob;
  onReview?: (job: ImportJob) => void;
  onRetry?: (job: ImportJob) => void;
  /**
   * Opens a failed import to be typed in by hand, beside what was sent. Offered
   * for a photographed card and for pasted text: a link has nothing of its own to type from.
   */
  onTypeIn?: (job: ImportJob) => void;
  onRemove?: (job: ImportJob) => void;
}) {
  const working = job.status === "queued" || job.status === "running";
  const failed = job.status === "failed";
  // What the import is called until it has a title, and where it is from once it has.
  const host =
    job.kind === "text"
      ? "Pasted text"
      : job.kind === "photo"
        ? // Its place in the sitting says which paper card it is, when the list knows it.
          job.card
          ? `Card ${job.card}`
          : "Photographed card"
        : job.kind === "video"
          ? job.platform
            ? `${PLATFORMS[job.platform]} video`
            : "Video"
          : importHost(job);
  const title = job.result?.draft.title.trim() || host;
  const Icon =
    job.kind === "text"
      ? ClipboardPaste
      : job.kind === "photo"
        ? Camera
        : job.kind === "video"
          ? Clapperboard
          : Link2;

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-rule px-4 py-2.5">
      <span
        aria-hidden="true"
        className="grid size-12 flex-none place-items-center rounded-sm bg-stock-plain text-ink"
      >
        <Icon size="1.375rem" />
      </span>
      {/* A failure's reason needs room: its text is wide enough to push the actions onto their own line. */}
      <span className={`flex-1 ${failed ? "min-w-[16rem]" : "min-w-[8rem]"}`}>
        <span className="block text-lg font-semibold leading-tight">{title}</span>
        <span className="mt-0.5 block text-sm">
          {working ? (
            <LoaderCircle
              aria-hidden="true"
              size="1rem"
              className="mr-1.5 inline-block animate-spin align-[-0.15em] motion-reduce:animate-none"
            />
          ) : null}
          {failed ? (
            <TriangleAlert
              aria-hidden="true"
              size="1rem"
              className="mr-1.5 inline-block align-[-0.15em]"
            />
          ) : null}
          <span className="font-semibold">
            {importStatus(job)}
            {working ? "…" : failed ? "." : ""}
          </span>
          {failed ? ` ${importFailure(job)}` : null}
          {/* On a phone the site takes its own line, so a line never ends on the dot. */}
          {failed || title === host ? null : (
            <span className="block md:inline">
              <span className="hidden md:inline"> · </span>
              {host}
            </span>
          )}
        </span>
      </span>
      {/* An action is offered only when there is something to do it. */}
      {job.status === "needs_review" && onReview ? (
        <Button onClick={() => onReview(job)}>
          {job.result?.readBy === "hand" ? "Type it in" : "Review"}
        </Button>
      ) : null}
      {failed && (onRetry || onRemove || onTypeIn) ? (
        <span className="flex flex-wrap gap-2">
          {onRetry ? (
            <Button
              variant="quiet"
              icon={<RotateCw aria-hidden="true" size="1.125rem" />}
              onClick={() => onRetry(job)}
            >
              Try again
            </Button>
          ) : null}
          {onTypeIn && (job.kind === "photo" || job.kind === "text") ? (
            <Button
              variant="quiet"
              icon={<PencilLine aria-hidden="true" size="1.125rem" />}
              onClick={() => onTypeIn(job)}
            >
              Type it in
            </Button>
          ) : null}
          {onRemove ? (
            <Button
              variant="quiet"
              icon={<Trash2 aria-hidden="true" size="1.125rem" />}
              onClick={() => onRemove(job)}
            >
              Remove
            </Button>
          ) : null}
        </span>
      ) : null}
    </li>
  );
}
