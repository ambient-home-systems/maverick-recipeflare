import type { ImportRun, ReportCard, UnsavedVideo } from "@recipeflare/schema";
import { Link } from "@tanstack/react-router";
import { ChevronRight, CloudOff, LoaderCircle, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Button } from "../../ui/Button";
import { DividerLinks } from "../../ui/DividerTabs";
import { EmptyState, Notice } from "../../ui/Notice";
import { Page } from "../../ui/Page";
import { SectionHead } from "../../ui/SectionHead";
import {
  amountWarning,
  changesDetail,
  changesHeadline,
  effortWords,
  fetcherWords,
  isUnderWay,
  platformSums,
  platformWordsOf,
  readFromWords,
  runStatus,
  summarize,
  sumWords,
  type VideoLine,
  videoLines,
  videoTable,
} from "./reportWords";

/**
 * One video in the list: its number, the same as in the copied table, and
 * what came of it. A saved one opens its recipe, whose link opens the video;
 * one waiting in review opens its review.
 */
function VideoRow({ line }: { line: VideoLine }) {
  const body = (
    <span className="flex min-w-0 flex-1 gap-3">
      <span className="w-[2.5ch] flex-none text-right font-semibold">{line.number}.</span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{line.title}</span>
        <span className="block text-sm">
          {[line.platform, line.from && line.from !== "nothing" ? `From ${line.from}` : ""]
            .filter((part) => part !== "")
            .join(" · ")}
        </span>
        <span className="block text-sm">
          {[line.reached, line.changes]
            .filter((part) => part !== "")
            .map((part) => (/[.!?]$/.test(part) ? part : `${part}.`))
            .join(" ")}
        </span>
        {line.warning ? (
          <span className="mt-1 flex items-start gap-2 text-sm font-semibold">
            <TriangleAlert aria-hidden="true" size="1.125rem" className="mt-px flex-none" />
            <span>{line.warning}</span>
          </span>
        ) : null}
      </span>
    </span>
  );
  const linkClass =
    "transition-rf flex min-h-touch items-center gap-3 px-4 py-2.5 text-ink no-underline hover:bg-surface-sunk";
  if (line.open && "recipe" in line.open) {
    return (
      <Link to="/recipes/$slug" params={{ slug: line.open.recipe }} className={linkClass}>
        {body}
        <ChevronRight aria-hidden="true" size="1.25rem" className="flex-none" />
      </Link>
    );
  }
  if (line.open) {
    return (
      <Link to="/imports/$id/review" params={{ id: line.open.review }} className={linkClass}>
        {body}
        <ChevronRight aria-hidden="true" size="1.25rem" className="flex-none" />
      </Link>
    );
  }
  return <div className="flex px-4 py-2.5">{body}</div>;
}

/** What came of pressing a compare button, said above the buttons. */
export type CompareSaid = { problem: boolean; words: string };

const SKELETON_ROWS = [0, 1, 2, 3];

const KIND_WORDS: Record<ReportCard["kind"], string> = {
  photo: "Photographed card",
  text: "Pasted text",
  url: "Link",
  video: "Video",
};

/** "Dec 7, 2026": the day an import was saved, in American style. */
const savedOn = (at: string) =>
  new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

/** One run's result: how many changes, where they were, and the warning that matters most. */
function RunResult({ lead, run }: { lead: string; run: ImportRun }) {
  const review = run.review;
  if (!review) {
    return (
      <p className="flex items-center gap-2 text-sm">
        {isUnderWay(run) ? (
          <LoaderCircle
            aria-hidden="true"
            size="1rem"
            className="flex-none animate-spin motion-reduce:animate-none"
          />
        ) : null}
        <span>
          <span className="font-semibold">{lead}:</span> {runStatus(run)}
          {fetcherWords(run) ? ` ${fetcherWords(run)}` : ""}
        </span>
      </p>
    );
  }
  const detail = changesDetail(review);
  const warning = amountWarning(review);
  return (
    <div>
      <p className="text-sm">
        <span className="font-semibold">
          {lead}: {changesHeadline(review)}.
        </span>
        {detail ? ` ${detail}` : ""}
        {effortWords(run) ? ` ${effortWords(run)}` : ""}
        {fetcherWords(run) ? ` ${fetcherWords(run)}` : ""}
      </p>
      {warning ? (
        <p className="mt-1 flex items-start gap-2 text-sm font-semibold">
          <TriangleAlert aria-hidden="true" size="1.125rem" className="mt-px flex-none" />
          <span>{warning}</span>
        </p>
      ) : null}
    </div>
  );
}

function CardRow({ card, titleOf }: { card: ReportCard; titleOf: (profile: string) => string }) {
  const title = card.title || "Untitled";
  const meta = [
    card.kind === "photo" && card.card !== undefined
      ? `${KIND_WORDS.photo} ${card.card}`
      : KIND_WORDS[card.kind],
    card.video && readFromWords(card.video) !== "nothing"
      ? `From ${readFromWords(card.video)}`
      : "",
    `Saved ${savedOn(card.savedAt)}`,
  ]
    .filter((part) => part !== "")
    .join(" · ");
  const name = (
    <span className="min-w-0 flex-1">
      <span className="block text-lg font-semibold">{title}</span>
      <span className="block text-sm">{meta}</span>
    </span>
  );
  return (
    <li className="border-b border-rule last:border-b-0">
      {card.slug ? (
        <Link
          to="/recipes/$slug"
          params={{ slug: card.slug }}
          className="transition-rf flex min-h-touch items-center gap-3 px-4 pt-3 pb-2 text-ink no-underline hover:bg-surface-sunk"
        >
          {name}
          <ChevronRight aria-hidden="true" size="1.25rem" className="flex-none" />
        </Link>
      ) : (
        <div className="flex min-h-touch items-center px-4 pt-3 pb-2">{name}</div>
      )}
      <div className="grid gap-2 px-4 pb-3">
        {card.slug ? null : <p className="text-sm">This recipe has since been deleted.</p>}
        {card.review ? (
          <RunResult
            lead={
              card.profile
                ? `As you saved it, from the draft by ${titleOf(card.profile)}`
                : "As you saved it"
            }
            run={card}
          />
        ) : card.video?.bookmark ? (
          <p className="text-sm">
            <span className="font-semibold">Kept as a bookmark.</span>{" "}
            {card.video.why ?? "It had no recipe to read."} Review changed nothing that could be
            counted.
          </p>
        ) : card.byHand ? (
          <p className="text-sm">
            <span className="font-semibold">Typed in by hand.</span> Nothing could be read from it
            {card.profile ? ` with ${titleOf(card.profile)}` : ""}.
          </p>
        ) : (
          <p className="text-sm">Saved before changes were recorded.</p>
        )}
        {card.comparisons.map((run) => (
          <RunResult
            key={run.id}
            lead={`Run again with ${run.profile ? titleOf(run.profile) : "AI"}`}
            run={run}
          />
        ))}
      </div>
    </li>
  );
}

/**
 * Every video, saved or not, as the gate run's sheet has it: counted by
 * platform, then one line each, with a button that copies them as a table.
 */
function VideosSection({
  lines,
  onCopy,
}: {
  lines: VideoLine[];
  onCopy?: (table: string) => Promise<void>;
}) {
  const [copied, setCopied] = useState<"done" | "failed" | null>(null);
  const copy = (handler: (table: string) => Promise<void>) => {
    setCopied(null);
    handler(videoTable(lines)).then(
      () => setCopied("done"),
      () => setCopied("failed"),
    );
  };
  return (
    <section aria-labelledby="report-videos">
      <SectionHead id="report-videos" title="Videos" />
      <p className="max-w-[60ch] px-4 py-3">
        Every video imported, saved or not, newest first and numbered as in the table: what it was
        read from, how it reached review and what review changed. Open one to see its recipe, and
        from there the video.
      </p>
      <h3 id="report-video-platforms" className="px-4 pt-1 pb-1 text-base font-bold">
        By platform
      </h3>
      <ul aria-labelledby="report-video-platforms">
        {platformSums(lines).map((sum) => (
          <li key={sum.platform} className="border-b border-rule px-4 py-2.5 last:border-b-0">
            <span className="block font-semibold">{sum.platform}</span>
            <span className="block text-sm">{platformWordsOf(sum)}</span>
          </li>
        ))}
      </ul>
      <h3
        id="report-video-each"
        className="border-t border-rule px-4 pt-3 pb-1 text-base font-bold"
      >
        Each video
      </h3>
      <ol aria-labelledby="report-video-each">
        {lines.map((line) => (
          <li key={line.id} className="border-b border-rule last:border-b-0">
            <VideoRow line={line} />
          </li>
        ))}
      </ol>
      {onCopy ? (
        <div className="grid gap-3 px-4 py-4">
          {copied ? (
            <Notice problem={copied === "failed"}>
              {copied === "done"
                ? "Copied as a table, with a column left for workarounds. It holds no links."
                : "It could not be copied. Your browser may not allow it here."}
            </Notice>
          ) : null}
          <div>
            <Button variant="quiet" onClick={() => copy(onCopy)}>
              Copy as a table
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

/**
 * The import report: for each saved import, how far what the cook saved was
 * from the draft, and how other sets of models did on the same card. A plain
 * ruled list. It is given the report; it fetches nothing itself.
 */
export function ImportReportScreen({
  cards,
  unsavedVideos = [],
  onCopyVideos,
  compareWith = [],
  titleOf = (profile) => profile,
  onCompare,
  comparing = null,
  compareSaid = null,
  failed = false,
  onRetry,
  signedOut = false,
  offline = false,
}: {
  /** Null while the report is on its way. */
  cards: ReportCard[] | null;
  /** Videos imported and not saved: on their way, waiting in review, or failed. */
  unsavedVideos?: UnsavedVideo[];
  /** Puts the videos' table where the cook can paste it. Without it there is no copy button. */
  onCopyVideos?: (table: string) => Promise<void>;
  /** The profiles the saved cards can be run again with. Empty for most people, and on most installs. */
  compareWith?: string[];
  /** What a set of models is called, for the name it is kept by. Without it the kept name is shown. */
  titleOf?: (profile: string) => string;
  onCompare?: (profile: string) => void;
  /** The profile whose runs are being started. */
  comparing?: string | null;
  compareSaid?: CompareSaid | null;
  failed?: boolean;
  onRetry?: () => void;
  signedOut?: boolean;
  offline?: boolean;
}) {
  const sums = cards ? summarize(cards) : [];
  const videos = cards ? videoLines(cards, unsavedVideos) : [];
  return (
    <>
      <DividerLinks
        label="Back to"
        to="/manage"
        links={[{ key: "manage", label: "Manage", stock: "plain" }]}
      />
      <Page
        joined
        title="Import report"
        aside={cards ? `${cards.length} saved ${cards.length === 1 ? "import" : "imports"}` : null}
      >
        {offline ? (
          <Notice icon={<CloudOff aria-hidden="true" size="1.125rem" className="flex-none" />}>
            You are offline. The report needs a connection.
          </Notice>
        ) : null}
        {failed && !signedOut && !offline ? (
          <>
            <Notice problem>The report could not be loaded.</Notice>
            <EmptyState
              title="Could not load the report"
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
        ) : cards === null ? (
          signedOut || offline ? null : (
            <ul aria-label="Loading the report" aria-busy="true">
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
        ) : cards.length === 0 ? (
          <>
            <EmptyState title="No imports saved yet">
              When an import is reviewed and saved, this page says how much of it had to be changed.
            </EmptyState>
            {videos.length > 0 ? <VideosSection lines={videos} onCopy={onCopyVideos} /> : null}
          </>
        ) : (
          <>
            <p className="max-w-[60ch] px-4 py-3">
              What was changed in review before each import was saved. One change is an ingredient
              line or a step that was reworded, added, removed or moved. Three or fewer, with no
              amount corrected that the import had not doubted, is minor fixes.
            </p>
            {sums.length > 0 ? (
              <section aria-labelledby="report-sums">
                <SectionHead id="report-sums" title="Added up" />
                <ul aria-labelledby="report-sums">
                  {sums.map((sum) => (
                    <li
                      key={sum.profile ?? ""}
                      className="border-b border-rule px-4 py-2.5 last:border-b-0"
                    >
                      <span className="block font-semibold">
                        {sum.profile === null
                          ? "As you saved them"
                          : `Run again with ${titleOf(sum.profile)}`}
                      </span>
                      <span className="block text-sm">
                        {sumWords(sum)}
                        {effortWords(sum, true) ? ` ${effortWords(sum, true)}` : ""}
                        {fetcherWords(sum, true) ? ` ${fetcherWords(sum, true)}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {videos.length > 0 ? <VideosSection lines={videos} onCopy={onCopyVideos} /> : null}
            <section aria-labelledby="report-cards">
              <SectionHead id="report-cards" title="Each import" />
              <ul aria-labelledby="report-cards">
                {cards.map((card) => (
                  <CardRow key={card.id} card={card} titleOf={titleOf} />
                ))}
              </ul>
            </section>
          </>
        )}
        {onCompare && compareWith.length > 0 && cards !== null && cards.length > 0 ? (
          <section aria-labelledby="report-compare">
            <SectionHead id="report-compare" title="Compare models" />
            <p className="max-w-[60ch] px-4 pt-3">
              Runs every saved card and pasted text again with another set of models, and measures
              each new draft against the recipe you saved. Each run asks a model, so it is billed
              and counts toward the day's allowance of AI imports.
            </p>
            {compareSaid ? (
              <div className="mt-3">
                <Notice problem={compareSaid.problem}>{compareSaid.words}</Notice>
              </div>
            ) : null}
            <div className="flex flex-wrap gap-3 px-4 py-4">
              {compareWith.map((profile) => (
                <Button
                  key={profile}
                  variant="quiet"
                  disabled={comparing !== null || offline}
                  onClick={() => onCompare(profile)}
                >
                  {comparing === profile ? "Starting…" : `Run again with ${titleOf(profile)}`}
                </Button>
              ))}
            </div>
          </section>
        ) : null}
      </Page>
    </>
  );
}
