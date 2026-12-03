import { Clapperboard, CloudOff, Copy, Download, Link2, ListChecks } from "lucide-react";
import { Button } from "../../ui/Button";
import { EmptyState, Notice } from "../../ui/Notice";
import { Page } from "../../ui/Page";

/** What the household already has of the shared link, once the server has said. */
export type AlreadyHave = {
  /** A recipe saved from the same link or video. */
  recipe?: { title: string; onOpen: () => void };
  /** An import of it still in the list: being read, or ready to review. */
  waiting?: { ready: boolean; onOpen: () => void };
};

/**
 * A link shared from another app (docs/phase-3-plan.md §6 and §8). It says
 * what the link is and whether the household has it already, and imports it
 * only when Import is pressed: any site can open this address.
 */
export function SharedScreen({
  link,
  what,
  already,
  onImport,
  onNotNow,
  onAdd,
  importing = false,
  importProblem,
  offline = false,
}: {
  /** The link to import, or null when what was shared has none. */
  link: string | null;
  /** What it is, in a few words: "A TikTok video". */
  what?: { words: string; video: boolean };
  already?: AlreadyHave;
  onImport?: () => void;
  /** Leaves without importing. */
  onNotNow?: () => void;
  /** Opens the Add page, for a share with no link in it. */
  onAdd?: () => void;
  importing?: boolean;
  /** Why the import could not be started, in a sentence. */
  importProblem?: string;
  offline?: boolean;
}) {
  if (link === null) {
    return (
      <Page title="Import a shared link">
        <EmptyState
          title="There is no link in what was shared"
          actions={
            onAdd ? (
              <Button variant="quiet" onClick={onAdd}>
                Go to Add
              </Button>
            ) : undefined
          }
        >
          Only a link can be shared to the app: a recipe page, or a video on TikTok, Instagram,
          YouTube or Facebook. To bring in text, copy it and paste it on the Add page.
        </EmptyState>
      </Page>
    );
  }

  const video = what?.video ?? false;
  const Icon = video ? Clapperboard : Link2;
  const it = video ? "this video" : "this page";

  return (
    <Page title="Import a shared link">
      {offline ? (
        <Notice icon={<CloudOff aria-hidden="true" size="1.125rem" className="flex-none" />}>
          You are offline. Importing needs a connection; the link stays here until there is one.
        </Notice>
      ) : null}

      {already?.recipe ? (
        <Notice icon={<Copy aria-hidden="true" size="1.125rem" className="flex-none" />}>
          You already have a recipe from {it}. It can still be imported again.
          <button
            type="button"
            onClick={already.recipe.onOpen}
            className="mt-1 flex min-h-touch items-center text-left font-bold underline"
          >
            {already.recipe.title}
          </button>
        </Notice>
      ) : null}

      {already?.waiting ? (
        <Notice icon={<ListChecks aria-hidden="true" size="1.125rem" className="flex-none" />}>
          {already.waiting.ready
            ? `An import of ${it} is in the list, ready to review.`
            : `An import of ${it} is in the list, being read.`}
          <button
            type="button"
            onClick={already.waiting.onOpen}
            className="mt-1 flex min-h-touch items-center text-left font-bold underline"
          >
            {already.waiting.ready ? "Review it" : "See the list"}
          </button>
        </Notice>
      ) : null}

      <section aria-labelledby="shared-heading" className="px-4 py-5">
        <h2 id="shared-heading" className="flex items-center gap-2 text-lg font-bold">
          <Icon aria-hidden="true" size="1.25rem" />
          {what?.words ?? "A link"}
        </h2>
        <p className="mt-2 max-w-[34rem] rounded-sm border border-rule bg-surface-sunk px-3 py-2 text-sm [overflow-wrap:anywhere]">
          {link}
        </p>
        <p className="mt-3 max-w-[38ch]">
          {video
            ? "The app reads the post, and what is said and shown in the video, and writes the recipe up for you to check."
            : "The app reads the page and shows you what it found to check."}{" "}
          Nothing is imported until you press Import, and nothing is saved until you have checked
          it.
        </p>
        {importProblem ? (
          <div className="mt-3 max-w-[34rem]">
            <Notice problem>{importProblem}</Notice>
          </div>
        ) : null}
        <div className="mt-5 flex flex-wrap gap-2">
          {onImport ? (
            <Button
              icon={<Download aria-hidden="true" size="1.25rem" />}
              onClick={onImport}
              disabled={offline}
              busy={importing}
            >
              Import
            </Button>
          ) : null}
          {onNotNow ? (
            <Button variant="quiet" onClick={onNotNow} disabled={importing}>
              Not now
            </Button>
          ) : null}
        </div>
      </section>
    </Page>
  );
}
