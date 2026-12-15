import { Link } from "@tanstack/react-router";
import { ChevronRight, CloudOff } from "lucide-react";
import { Button } from "../../ui/Button";
import { EmptyState, Notice } from "../../ui/Notice";
import { Page } from "../../ui/Page";

export type ManageListKey = "categories" | "tags" | "tools" | "foods" | "units" | "labels";

export type ManageGroup = {
  key: ManageListKey;
  name: string;
  /** What the list is, in a few words. */
  detail: string;
  /** How many entries it has. Null while loading. */
  count: number | null;
};

/**
 * The household's lists, as an index: six ruled rows, each leading to its
 * list. It is given the counts; it fetches nothing itself.
 */
export function ManageIndexScreen({
  groups,
  failed = false,
  onRetry,
  signedOut = false,
  offline = false,
  signIn,
}: {
  groups: ManageGroup[];
  failed?: boolean;
  onRetry?: () => void;
  signedOut?: boolean;
  offline?: boolean;
  /**
   * Given where passkeys sign people in: the rows for the member's own sign-in, and,
   * for the owner, the household's members.
   */
  signIn?: { owner: boolean };
}) {
  return (
    <Page title="Manage">
      {offline ? (
        <Notice icon={<CloudOff aria-hidden="true" size="1.125rem" className="flex-none" />}>
          You are offline. The lists can be read; changing them needs a connection.
        </Notice>
      ) : null}
      {failed && !signedOut ? (
        <>
          <Notice problem>The lists could not be loaded.</Notice>
          <EmptyState
            title="Could not load your lists"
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
      ) : (
        <>
          <ul aria-label="Lists">
            {groups.map((group) => (
              <li key={group.key} className="border-b border-rule last:border-b-0">
                <Link
                  to="/manage/$list"
                  params={{ list: group.key }}
                  className="transition-rf flex min-h-touch items-center gap-3 px-4 py-3 text-ink no-underline hover:bg-surface-sunk"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-lg font-semibold">{group.name}</span>
                    <span className="block text-sm">{group.detail}</span>
                  </span>
                  {group.count === null ? null : (
                    <span className="flex-none text-base font-semibold">{group.count}</span>
                  )}
                  <ChevronRight aria-hidden="true" size="1.25rem" className="flex-none" />
                </Link>
              </li>
            ))}
          </ul>
          {/* Not lists of the household's: what importing did, and what it is done with. */}
          <ul aria-label="Importing" className="border-t border-rule-strong">
            <li className="border-b border-rule">
              <Link
                to="/manage/import-report"
                className="transition-rf flex min-h-touch items-center gap-3 px-4 py-3 text-ink no-underline hover:bg-surface-sunk"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-semibold">Import report</span>
                  <span className="block text-sm">How much each import was changed in review.</span>
                </span>
                <ChevronRight aria-hidden="true" size="1.25rem" className="flex-none" />
              </Link>
            </li>
            <li>
              <Link
                to="/manage/ai-log"
                className="transition-rf flex min-h-touch items-center gap-3 px-4 py-3 text-ink no-underline hover:bg-surface-sunk"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-semibold">AI log</span>
                  <span className="block text-sm">
                    How long the AI has been taking, and what failed.
                  </span>
                </span>
                <ChevronRight aria-hidden="true" size="1.25rem" className="flex-none" />
              </Link>
            </li>
            <li className="border-t border-rule">
              <Link
                to="/manage/ai-models"
                className="transition-rf flex min-h-touch items-center gap-3 px-4 py-3 text-ink no-underline hover:bg-surface-sunk"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-semibold">AI models</span>
                  <span className="block text-sm">
                    Which models read cards and write recipes up.
                  </span>
                </span>
                <ChevronRight aria-hidden="true" size="1.25rem" className="flex-none" />
              </Link>
            </li>
          </ul>
          {signIn ? (
            <ul aria-label="Signing in" className="border-t border-rule-strong">
              <li>
                <Link
                  to="/manage/sign-in"
                  className="transition-rf flex min-h-touch items-center gap-3 px-4 py-3 text-ink no-underline hover:bg-surface-sunk"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-lg font-semibold">Your sign-in</span>
                    <span className="block text-sm">
                      Your passkeys, the devices signed in, and signing out.
                    </span>
                  </span>
                  <ChevronRight aria-hidden="true" size="1.25rem" className="flex-none" />
                </Link>
              </li>
              {signIn.owner ? (
                <li className="border-t border-rule">
                  <Link
                    to="/manage/members"
                    className="transition-rf flex min-h-touch items-center gap-3 px-4 py-3 text-ink no-underline hover:bg-surface-sunk"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-lg font-semibold">Members</span>
                      <span className="block text-sm">
                        Who is in the household, and invites for someone new.
                      </span>
                    </span>
                    <ChevronRight aria-hidden="true" size="1.25rem" className="flex-none" />
                  </Link>
                </li>
              ) : null}
            </ul>
          ) : null}
        </>
      )}
    </Page>
  );
}
