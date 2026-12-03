import { type FetchedPost, type FetcherDownload, videoLink } from "@recipeflare/schema";
import type { FetcherTool } from "./index";

/**
 * A scripted stand-in for the video fetcher, for a computer with no Container:
 * `pnpm dev` and the end-to-end run, with `FETCHER_MODE=stand-in`, a setting
 * the deploy script never passes on. Like the stand-in model it is refused
 * off localhost. It downloads nothing and asks no platform anything: it
 * answers from the link alone, so that every way a video import goes can be
 * driven from end to end.
 *
 * - A link with `refused` in it is turned away, as a platform's bot check
 *   would: the import ends as a bookmark.
 * - A link with `said` in it is a video whose post text holds no recipe: its
 *   audio and a frame are handed over, to be listened to and read.
 * - Any other video link's post text holds the whole recipe.
 *
 * Every post, title and word here is invented.
 */

/** A post text a cook might write, with the recipe in it. */
export const STAND_IN_POST = `Stand-in toast

Ingredients:
2 slices bread
1 tbsp butter
1 pinch salt

Method:
Toast the bread until golden.
Spread the butter on it and add the salt.`;

/** A post text with no recipe in it. */
export const STAND_IN_SAID = "Breakfast in two minutes #toast";

const SITES = {
  tiktok: "TikTok",
  instagram: "Instagram",
  youtube: "Youtube",
  facebook: "Facebook",
};

function postFor(url: string): FetchedPost {
  const video = videoLink(url);
  const said = /said/i.test(url);
  return {
    site: video ? SITES[video.platform] : "Generic",
    id: video?.id ?? "stand-in",
    title: said ? "Toast, said out loud" : "Stand-in toast",
    caption: said ? STAND_IN_SAID : STAND_IN_POST,
    picture: null,
    seconds: 60,
    uploader: "A stand-in cook",
    subtitles: [],
    autoSubtitles: [],
    language: "en",
    hasAudio: true,
    hasVideo: true,
    items: null,
  };
}

const VERSION = "stand-in";

/** What the stand-in hands over for a video whose recipe is only said: its audio and one frame. */
const FILES = [
  { name: "audio-00.mp3", kind: "audio", bytes: 4, language: null },
  { name: "frame-1.jpg", kind: "frame", bytes: 4, language: null },
] as const;

export const standInFetcher: FetcherTool = {
  async probe(url) {
    if (/refused/i.test(url)) {
      return {
        probe: {
          ok: false,
          ytDlp: VERSION,
          milliseconds: 0,
          reason: "refused",
          detail: "The stand-in turns away every link with refused in it",
        },
        startedIn: null,
      };
    }
    return {
      probe: { ok: true, ytDlp: VERSION, milliseconds: 0, post: postFor(url) },
      startedIn: null,
    };
  },
  async download(url, _want, keep) {
    if (/refused/i.test(url)) {
      return {
        ok: false,
        ytDlp: VERSION,
        milliseconds: 0,
        reason: "refused",
        detail: "The stand-in turns away every link with refused in it",
      };
    }
    // The stand-in model hears and reads the same in any bytes.
    for (const file of FILES) {
      await keep({ ...file }, new TextEncoder().encode("none").buffer as ArrayBuffer);
    }
    const answer: FetcherDownload = {
      ok: true,
      ytDlp: VERSION,
      milliseconds: 0,
      id: "stand-in-fetch",
      files: FILES.map((file) => ({ ...file })),
      cut: false,
    };
    return answer;
  },
};
