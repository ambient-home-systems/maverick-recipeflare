import { UrlImportRequest, videoLink } from "@recipeflare/schema";
import { articleFor, PLATFORMS } from "../recipes/ImportRow";

/**
 * What another app shared with this one (docs/phase-3-plan.md §6): the share
 * sheet opens `/add/shared` with a `title`, a `text` and a `url`, any of which
 * may be missing. Android puts a link in `text`, often after words of its own,
 * and now and then in `title`.
 */
export type Shared = { title?: string; text?: string; url?: string };

/** The longest a shared field is kept: more than any link, and short enough for an address. */
const SHARED_LENGTH = 4000;

/** The fields of a share, as the address gives them: strings only, cut to a length. */
export function sharedFrom(raw: Record<string, unknown>): Shared {
  const shared: Shared = {};
  for (const key of ["title", "text", "url"] as const) {
    const value = raw[key];
    if (typeof value === "string" && value.trim() !== "") {
      shared[key] = value.slice(0, SHARED_LENGTH);
    }
  }
  return shared;
}

/** Punctuation that ends a sentence around a link, not the link: "see https://x.com/a)." */
const TRAILING = /[).,;:!?'"’”»\]]+$/;

/**
 * The link to import: the first `http` or `https` address in the shared `url`,
 * then in `text`, then in `title`. Null when none of them has one the app can
 * import. Nothing is fetched: this only reads what was handed over.
 */
export function sharedLink(shared: Shared): string | null {
  for (const field of [shared.url, shared.text, shared.title]) {
    for (const found of (field ?? "").matchAll(/https?:\/\/[^\s<>"]+/gi)) {
      const candidate = found[0].replace(TRAILING, "");
      const request = UrlImportRequest.safeParse({ kind: "url", url: candidate });
      if (request.success) {
        return request.data.url;
      }
    }
  }
  return null;
}

/** What a link is, in a few words: "A TikTok video", "A recipe page on kitchen.example.com". */
export function whatLinkIs(url: string): { words: string; video: boolean } {
  const video = videoLink(url);
  if (video !== null) {
    const name = PLATFORMS[video.platform];
    const article = articleFor(name);
    return { words: `${article[0]?.toUpperCase()}${article.slice(1)} ${name} video`, video: true };
  }
  try {
    return {
      words: `A page on ${new URL(url).hostname.replace(/^www\./, "")}`,
      video: false,
    };
  } catch {
    return { words: "A page", video: false };
  }
}
