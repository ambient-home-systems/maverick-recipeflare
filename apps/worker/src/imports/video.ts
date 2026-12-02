import { canonicalVideo, videoLink } from "@recipeflare/schema";
import type { ImportHandler } from "./runner";
import { checkedUrl, importFromUrl } from "./url";

/**
 * A video import (docs/phase-3-plan.md §4). Until T3.3 gives it stages of its
 * own (the post's text through the fetcher, then the video), it is read as a
 * link is: a video's page is asked for and read for a recipe as any page is.
 * What it adds now is that the app knows it is a video, on which platform,
 * and by the video's own address.
 */
export const importFromVideo: ImportHandler = (job, input, tools, work) =>
  importFromUrl(job, input, tools, work);

/** How long following a short link may take before the link is kept as it is. */
const FOLLOW_MS = 5_000;
const MAX_HOPS = 5;

/**
 * Follows a short link to a video (`vm.tiktok.com/…`, `fb.watch/…`, a share
 * link) by its redirects, without reading any page, until it reaches an
 * address that names the video. Every address on the way is checked as a link
 * import's is. Never throws: a short link that cannot be followed, or does not
 * lead to a video, is kept as it was given, and yt-dlp follows it later.
 */
export async function followShortLink(link: string, fetcher: typeof fetch): Promise<string> {
  const signal = AbortSignal.timeout(FOLLOW_MS);
  let current: URL;
  try {
    current = checkedUrl(link);
  } catch {
    return link;
  }
  for (let hop = 0; hop < MAX_HOPS; hop++) {
    let response: Response;
    try {
      response = await fetcher(current.toString(), { method: "GET", redirect: "manual", signal });
    } catch {
      return link;
    }
    await response.body?.cancel();
    const location = response.headers.get("Location");
    if (response.status < 300 || response.status >= 400 || location === null) {
      return link;
    }
    try {
      current = checkedUrl(new URL(location, current).toString());
    } catch {
      return link;
    }
    if (canonicalVideo(current.toString()) !== null) {
      return current.toString();
    }
    if (videoLink(current.toString()) === null) {
      // It led away from the platform's videos, to a sign-in page or elsewhere.
      return link;
    }
  }
  return link;
}
