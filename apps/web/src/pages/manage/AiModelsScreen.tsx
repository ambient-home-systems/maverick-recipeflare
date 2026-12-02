import type { AiModelsResponse, AiProfileChoice } from "@recipeflare/schema";
import { Link } from "@tanstack/react-router";
import { CloudOff } from "lucide-react";
import { Button } from "../../ui/Button";
import { DividerLinks } from "../../ui/DividerTabs";
import { EmptyState, Notice } from "../../ui/Notice";
import { Page } from "../../ui/Page";
import { setCautions, setSentence, setTitle } from "./aiModelsWords";

/** What came of pressing Save, said above the choices. */
export type ModelsSaid = { problem: boolean; words: string };

const SKELETON_ROWS = [0, 1, 2];

/** What a set is called and what it is, with the marks that say which is in use. */
function SetWords({ set, models }: { set: AiProfileChoice; models: AiModelsResponse }) {
  const marks = [
    set.name === models.profile ? "In use" : "",
    set.name === models.fallback ? "The default" : "",
  ].filter((mark) => mark !== "");
  const cautions = setCautions(set);
  return (
    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
      <span className="block text-lg font-semibold">{setTitle(set)}</span>
      {/* On a line of their own: a title of two models fills the row. */}
      {marks.length > 0 ? (
        <span className="block text-sm font-bold">{marks.join(" · ")}</span>
      ) : null}
      <span className="block text-sm">{setSentence(set)}</span>
      {cautions ? <span className="block text-sm font-semibold">{cautions}</span> : null}
    </span>
  );
}

/**
 * Which AI models the app uses. The owner picks one set of them and saves;
 * anyone else is shown which is in use. It is given the choice; it fetches
 * nothing itself.
 */
export function AiModelsScreen({
  models,
  picked,
  onPick,
  onSave,
  saving = false,
  said = null,
  failed = false,
  onRetry,
  signedOut = false,
  offline = false,
}: {
  /** Null while the choice is on its way. */
  models: AiModelsResponse | null;
  /** The set that is marked: the one in use until another is picked. */
  picked?: string | null;
  onPick?: (name: string) => void;
  /** Keeps what is picked. Only the owner's screen is handed it. */
  onSave?: () => void;
  saving?: boolean;
  said?: ModelsSaid | null;
  failed?: boolean;
  onRetry?: () => void;
  signedOut?: boolean;
  offline?: boolean;
}) {
  const marked = picked ?? models?.profile ?? null;
  const mayChoose = Boolean(models?.canChange && onPick && onSave);
  const known = models?.profiles.some((set) => set.name === models.profile) ?? true;
  return (
    <>
      <DividerLinks
        label="Back to"
        to="/manage"
        links={[{ key: "manage", label: "Manage", stock: "plain" }]}
      />
      <Page joined title="AI models">
        {offline ? (
          <Notice icon={<CloudOff aria-hidden="true" size="1.125rem" className="flex-none" />}>
            You are offline. Choosing the models needs a connection.
          </Notice>
        ) : null}
        {failed && !signedOut && !offline ? (
          <>
            <Notice problem>The models could not be loaded.</Notice>
            <EmptyState
              title="Could not load the models"
              actions={
                onRetry ? (
                  <Button variant="quiet" onClick={onRetry}>
                    Try again
                  </Button>
                ) : null
              }
            >
              Something went wrong between here and the server. Nothing has been changed.
            </EmptyState>
          </>
        ) : models === null ? (
          signedOut || offline ? null : (
            <ul aria-label="Loading the models" aria-busy="true">
              {SKELETON_ROWS.map((row) => (
                <li
                  key={row}
                  className="grid gap-2 border-b border-rule px-4 py-3.5 last:border-b-0"
                >
                  <span className="skeleton h-4 w-2/5" />
                  <span className="skeleton h-3 w-3/5" />
                </li>
              ))}
            </ul>
          )
        ) : (
          <>
            <p className="max-w-[60ch] px-4 py-3">
              Importing a photographed card, pasted text or a page with no recipe data asks AI
              models to read it and write it up. These are the models that can do it. The{" "}
              <Link to="/manage/import-report" className="font-semibold underline">
                import report
              </Link>{" "}
              says how much each import had to be changed in review.
            </p>
            {known ? null : (
              <Notice problem>
                This install is set to use “{models.profile}”, which is not one of these. Importing
                with AI fails until one of these is chosen.
              </Notice>
            )}
            {said ? <Notice problem={said.problem}>{said.words}</Notice> : null}
            {mayChoose ? (
              <fieldset className="min-w-0 border-t border-rule">
                <legend className="sr-only">The models to use</legend>
                {models.profiles.map((set) => (
                  <label
                    key={set.name}
                    // "relative" keeps the hidden input inside its row, so it scrolls with the page.
                    className={`transition-rf relative flex min-h-touch cursor-pointer items-start gap-3 border-b border-rule px-4 py-3 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-focus has-[:focus-visible]:[outline-offset:-3px] ${
                      marked === set.name ? "bg-surface-sunk" : "bg-surface hover:bg-surface-sunk"
                    }`}
                  >
                    <input
                      type="radio"
                      name="ai-models"
                      value={set.name}
                      checked={marked === set.name}
                      onChange={() => onPick?.(set.name)}
                      disabled={saving || offline}
                      className="sr-only"
                    />
                    <span
                      aria-hidden="true"
                      className="mt-0.5 grid size-7 flex-none place-items-center rounded-full border-2 border-rule-strong bg-surface"
                    >
                      {marked === set.name ? (
                        <span className="size-3.5 rounded-full bg-primary" />
                      ) : null}
                    </span>
                    <SetWords set={set} models={models} />
                  </label>
                ))}
              </fieldset>
            ) : (
              <>
                <ul aria-label="The models" className="border-t border-rule">
                  {models.profiles.map((set) => (
                    <li
                      key={set.name}
                      className={`flex border-b border-rule px-4 py-3 ${
                        set.name === models.profile ? "bg-surface-sunk" : ""
                      }`}
                    >
                      <SetWords set={set} models={models} />
                    </li>
                  ))}
                </ul>
                {models.canChange ? null : (
                  <p className="px-4 py-3 text-sm">
                    Only the owner of this household can change which is used.
                  </p>
                )}
              </>
            )}
          </>
        )}
        {mayChoose && models ? (
          <div className="bottom-[var(--rf-nav-height)] z-[5] flex flex-wrap gap-2 border-t border-rule-strong bg-surface px-4 py-2.5 [@media(min-height:36rem)]:sticky">
            <Button
              variant="primary"
              onClick={onSave}
              disabled={saving || offline || marked === null || marked === models.profile}
            >
              {saving ? "Saving…" : "Save"}
            </Button>
          </div>
        ) : null}
      </Page>
    </>
  );
}
