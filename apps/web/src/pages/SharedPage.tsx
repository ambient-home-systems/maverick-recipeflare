import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { useMemo } from "react";
import { SignedOutError, UnreachableError } from "../api/client";
import { useLinkCheck, useStartImport } from "../api/queries";
import { useOnline } from "../api/useOnline";
import { SharedScreen } from "./add/SharedScreen";
import { sharedLink, whatLinkIs } from "./add/sharedLink";

const route = getRouteApi("/add/shared");

/** Why the import could not be started, in words for the cook. */
function startProblem(error: unknown): string {
  if (error instanceof SignedOutError) {
    return "It was not imported: you have been signed out. Sign in again, then press Import. The link stays here.";
  }
  if (error instanceof UnreachableError) {
    return "It was not imported: the server could not be reached. Try again when there is a connection.";
  }
  return "It was not imported. Try again.";
}

/**
 * Where the share sheet opens the app (`share_target` in the manifest). The
 * link comes in the address, and any site can open this address with any
 * link, so nothing is imported until the cook presses Import. Asking whether
 * the household has the link already imports nothing.
 */
export function SharedPage() {
  const shared = route.useSearch();
  const navigate = useNavigate();
  const online = useOnline();
  const start = useStartImport();
  const link = useMemo(() => sharedLink(shared), [shared]);
  const check = useLinkCheck(link);
  const known = check.data;
  const toList = () => void navigate({ to: "/", search: {} });

  return (
    <SharedScreen
      link={link}
      // The server follows a short link to its video; until it has said, the link speaks for itself.
      what={link === null ? undefined : whatLinkIs(known?.url ?? link)}
      already={{
        recipe: known?.recipe
          ? {
              title: known.recipe.title,
              onOpen: () =>
                void navigate({
                  to: "/recipes/$slug",
                  params: { slug: known.recipe?.slug ?? "" },
                  search: {},
                }),
            }
          : undefined,
        waiting: known?.waiting
          ? {
              ready: known.waiting.status === "needs_review",
              onOpen: () =>
                known.waiting?.status === "needs_review"
                  ? void navigate({ to: "/imports/$id/review", params: { id: known.waiting.id } })
                  : toList(),
            }
          : undefined,
      }}
      onImport={() => {
        if (link !== null) {
          start.mutate({ kind: "url", url: link }, { onSuccess: toList });
        }
      }}
      onNotNow={toList}
      onAdd={() => void navigate({ to: "/add" })}
      importing={start.isPending}
      importProblem={start.isError ? startProblem(start.error) : undefined}
      offline={!online}
    />
  );
}
