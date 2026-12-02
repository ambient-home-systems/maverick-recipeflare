import type { AiLogEntry, AiLogResponse } from "@recipeflare/schema";
import { CloudOff } from "lucide-react";
import { Button } from "../../ui/Button";
import { DividerLinks } from "../../ui/DividerTabs";
import { EmptyState, Notice } from "../../ui/Notice";
import { Page } from "../../ui/Page";
import { SectionHead } from "../../ui/SectionHead";
import {
  callName,
  jobName,
  modelName,
  outcomeWords,
  periodCostWords,
  sumSentence,
  whenWords,
} from "./aiLogWords";
import { tookWords } from "./reportWords";

const SKELETON_ROWS = [0, 1, 2];

/** One call, as a line: when, what it did, how long it took. */
function CallRow({
  entry,
  why,
  nameOf,
}: {
  entry: AiLogEntry;
  why?: boolean;
  nameOf: (model: string) => string;
}) {
  return (
    <li className="border-b border-rule px-4 py-2.5 last:border-b-0">
      <span className="block font-semibold">
        {tookWords(entry.milliseconds)} · {callName(entry, nameOf)}
      </span>
      <span className="block text-sm [overflow-wrap:anywhere]">
        {whenWords(entry.at)}. {outcomeWords(entry)}.{why && entry.detail ? ` ${entry.detail}` : ""}
      </span>
    </li>
  );
}

/**
 * The AI log: how long each job the app asks a model to do has been taking,
 * the slowest calls and the latest that failed. A plain ruled list. It is
 * given the log; it fetches nothing itself.
 */
export function AiLogScreen({
  log,
  nameOf = modelName,
  failed = false,
  onRetry,
  signedOut = false,
  offline = false,
}: {
  /** Null while the log is on its way. */
  log: AiLogResponse | null;
  /** A model's own name for its ID, when the page knows it. */
  nameOf?: (model: string) => string;
  failed?: boolean;
  onRetry?: () => void;
  signedOut?: boolean;
  offline?: boolean;
}) {
  return (
    <>
      <DividerLinks
        label="Back to"
        to="/manage"
        links={[{ key: "manage", label: "Manage", stock: "plain" }]}
      />
      <Page
        joined
        title="AI log"
        aside={log ? `${log.calls} ${log.calls === 1 ? "call" : "calls"}` : null}
      >
        {offline ? (
          <Notice icon={<CloudOff aria-hidden="true" size="1.125rem" className="flex-none" />}>
            You are offline. The log needs a connection.
          </Notice>
        ) : null}
        {failed && !signedOut && !offline ? (
          <>
            <Notice problem>The log could not be loaded.</Notice>
            <EmptyState
              title="Could not load the log"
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
        ) : log === null ? (
          signedOut || offline ? null : (
            <ul aria-label="Loading the log" aria-busy="true">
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
        ) : log.calls === 0 ? (
          <EmptyState title="No AI calls yet">
            When the app asks an AI model to read a card or write a recipe up, the call is listed
            here with how long it took.
          </EmptyState>
        ) : (
          <>
            <p className="max-w-[60ch] px-4 py-3">
              Each time the app asks an AI model, it writes down what for, which model, how long it
              took and how it ended. Nothing that was asked or answered is kept. These are the calls
              of the last thirty days. {periodCostWords(log)}
            </p>
            <section aria-labelledby="ai-log-jobs">
              <SectionHead id="ai-log-jobs" title="By job" />
              <ul aria-labelledby="ai-log-jobs">
                {log.sums.map((sum) => (
                  <li
                    key={`${sum.job} ${sum.model}`}
                    className="border-b border-rule px-4 py-2.5 last:border-b-0"
                  >
                    <span className="block font-semibold">
                      {jobName(sum.job)}, with {nameOf(sum.model)}
                    </span>
                    <span className="block text-sm">{sumSentence(sum)}</span>
                  </li>
                ))}
              </ul>
            </section>
            <section aria-labelledby="ai-log-slowest">
              <SectionHead id="ai-log-slowest" title="Slowest" />
              <ul aria-labelledby="ai-log-slowest">
                {log.slowest.map((entry) => (
                  <CallRow
                    key={`${entry.at} ${entry.task} ${entry.milliseconds}`}
                    entry={entry}
                    nameOf={nameOf}
                  />
                ))}
              </ul>
            </section>
            {log.failures.length > 0 ? (
              <section aria-labelledby="ai-log-failed">
                <SectionHead id="ai-log-failed" title="Latest that failed" />
                <ul aria-labelledby="ai-log-failed">
                  {log.failures.map((entry) => (
                    <CallRow
                      key={`${entry.at} ${entry.task} ${entry.milliseconds}`}
                      entry={entry}
                      nameOf={nameOf}
                      why
                    />
                  ))}
                </ul>
              </section>
            ) : null}
          </>
        )}
      </Page>
    </>
  );
}
