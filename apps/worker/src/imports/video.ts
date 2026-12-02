import {
  canonicalVideo,
  type FetchedPost,
  type FetcherReason,
  type FetcherWant,
  LIMITS,
  looksEnglish,
  namedSites,
  postHasRecipe,
  RecipeDraft,
  type VideoPlatform,
  videoLink,
} from "@recipeflare/schema";
import { keepImportMedia } from "../media";
import { afterBuild, detailsStage } from "./details";
import { draftWithOrganizers } from "./organizers";
import {
  type ImportHandler,
  isLastAttempt,
  LinkOnly,
  NextStage,
  PermanentImportError,
  RetryableImportError,
} from "./runner";
import { translateStage } from "./translate";
import { checkedUrl } from "./url";

/**
 * A video import (docs/phase-3-plan.md §4). Its first stage, `post`, asks the
 * fetcher for the post's metadata only: its text, title and picture, with
 * nothing downloaded. When the post text holds a recipe (`postHasRecipe()`),
 * `build` writes it up as it does pasted text. When it does not, or the post
 * cannot be had, the video is kept as a bookmark: its title, link and picture,
 * which review offers to save as a link, beside any website the post names.
 *
 * When the post text holds no recipe, `download` fetches what the video itself
 * has: its captions in its own language when it has some, its audio when it
 * has none, six frames, or a picture post's pictures, into R2 under
 * `import-media/<job>/`. Reading them is T3.5's; until then the import ends
 * there as a bookmark.
 */

/** What the `post` stage keeps of a post for `build`, `download`, or a bookmark. */
type Post = {
  text: string | null;
  title: string | null;
  picture: string | null;
  uploader: string | null;
  sites: string[];
  /** What the probe said the video has, for `download` to ask for. */
  subtitles: string[];
  autoSubtitles: string[];
  language: string | null;
  seconds: number | null;
  hasAudio: boolean;
  hasVideo: boolean;
};

/** How many frames are fetched for the words on screen (decision 9 of the plan). */
export const FRAMES = 6;

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

/** What each platform is called, for a bookmark's title and its note. */
const PLATFORM_NAMES: Record<VideoPlatform, string> = {
  tiktok: "TikTok",
  instagram: "Instagram",
  youtube: "YouTube",
  facebook: "Facebook",
};

/** Why a post could not be had, in a sentence for review. */
const NOT_HAD: Record<FetcherReason, string> = {
  refused: "The site turned the app away for this video.",
  sign_in: "The post can only be seen signed in.",
  private: "The post is private.",
  gone: "The post is gone, or the link is wrong.",
  no_video: "The post has no video: its pictures cannot be read yet.",
  unsupported: "The app cannot read videos from this site.",
  timeout: "The video could not be fetched, after several tries.",
  failed: "The video could not be fetched, after several tries.",
  unavailable: "The video could not be fetched, after several tries.",
};

const NOTES = {
  fetched:
    "The post's text holds no recipe. What the video has was fetched, but the app cannot read it yet.",
  noFetcher:
    "Videos cannot be read on this install. If the post's text holds the recipe, paste it on the Add page.",
  notInPost:
    "The post's text holds no recipe, and the app cannot read the video itself yet. The post's text is beside it.",
  noRecipe: "No recipe could be read from the post's text, which is beside it.",
};

const AS_LINK = " It is kept as a link.";

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : null;

/** A post as the `post` stage kept it in `work`. */
function postIn(work: Record<string, unknown>): Post {
  const kept = (work.post ?? {}) as Record<string, unknown>;
  return {
    text: text(kept.text),
    title: text(kept.title),
    picture: text(kept.picture),
    uploader: text(kept.uploader),
    sites: strings(kept.sites),
    subtitles: strings(kept.subtitles),
    autoSubtitles: strings(kept.autoSubtitles),
    language: text(kept.language),
    seconds: typeof kept.seconds === "number" ? kept.seconds : null,
    hasAudio: kept.hasAudio === true,
    hasVideo: kept.hasVideo !== false,
  };
}

/** A post as the probe saw it. */
function postOf(seen: FetchedPost): Post {
  return {
    text: text(seen.caption),
    title: text(seen.title),
    picture: text(seen.picture),
    uploader: text(seen.uploader),
    sites: namedSites(seen.caption),
    subtitles: seen.subtitles,
    autoSubtitles: seen.autoSubtitles,
    language: text(seen.language),
    seconds: seen.seconds,
    hasAudio: seen.hasAudio,
    hasVideo: seen.hasVideo,
  };
}

/** A post nothing is known of but its link: a post of pictures the probe could not describe. */
const PICTURE_POST: Post = {
  text: null,
  title: null,
  picture: null,
  uploader: null,
  sites: [],
  subtitles: [],
  autoSubtitles: [],
  language: null,
  seconds: null,
  hasAudio: false,
  hasVideo: false,
};

/** Whether a caption's language is the one wanted: `en`, `en-US`, `en_US` and `en-orig` are all English. */
const isIn = (caption: string, language: string) =>
  caption.toLowerCase().split(/[-_]/)[0] === language.toLowerCase().split(/[-_]/)[0];

/**
 * The captions to fetch: those someone wrote, else those the platform made,
 * in the video's own language when it says which, or the post text's when it
 * reads as English, at most two.
 */
export function captionsFor(post: Post): string[] {
  const language = post.language ?? (post.text !== null && looksEnglish(post.text) ? "en" : null);
  for (const offered of [post.subtitles, post.autoSubtitles]) {
    if (offered.length === 0) {
      continue;
    }
    const own = language === null ? [] : offered.filter((caption) => isIn(caption, language));
    return (own.length > 0 ? own : offered).slice(0, 2);
  }
  return [];
}

/** What `download` asks the fetcher for. */
export function wantFor(post: Post): FetcherWant {
  if (!post.hasVideo) {
    return { subtitles: [], audio: false, frames: 0, pictures: true, seconds: null };
  }
  const subtitles = captionsFor(post);
  return {
    subtitles,
    // The captions are what was said; without them the audio is listened to.
    audio: subtitles.length === 0 && post.hasAudio,
    frames: FRAMES,
    pictures: false,
    seconds: post.seconds,
  };
}

/** A picture's address, only when it is one a link import would ask for. */
function pictureOf(address: string | null): string | null {
  if (address === null) {
    return null;
  }
  try {
    return checkedUrl(address).toString();
  } catch {
    return null;
  }
}

/** The bookmark of a video: its title, link and picture, and why it is no more. */
function bookmark(link: string, platform: VideoPlatform | null, post: Post | null, note: string) {
  const name = platform ? PLATFORM_NAMES[platform] : null;
  const title = post?.title ?? (name ? `${name} video` : "Video");
  const draft = RecipeDraft.parse({
    title: title.slice(0, LIMITS.titleLength),
    sourceUrl: canonicalVideo(link) ?? link,
    sourceName: post?.uploader?.slice(0, LIMITS.sourceNameLength) ?? name,
    imageUrl: pictureOf(post?.picture ?? null),
  });
  return new LinkOnly(draft, `${note}${AS_LINK}`, post?.text ?? null, post?.sites ?? []);
}

/**
 * The `download` stage: what the video has, fetched into R2. Safe to run
 * twice: a second run writes the same names, and replaces the first's files.
 */
async function downloadStage(
  job: Parameters<ImportHandler>[0],
  link: string,
  platform: VideoPlatform | null,
  post: Post,
  tools: Parameters<ImportHandler>[2],
) {
  const fetcher = tools.fetcher ?? null;
  if (fetcher === null) {
    return bookmark(link, platform, post, NOTES.noFetcher);
  }
  const fetched = await fetcher.download(link, wantFor(post), (file, body) =>
    keepImportMedia(tools.env.MEDIA, job.id, file.name, body),
  );
  if (!fetched.ok) {
    const passing =
      fetched.reason === "failed" ||
      fetched.reason === "timeout" ||
      fetched.reason === "unavailable";
    if (passing && !isLastAttempt(job)) {
      throw new RetryableImportError(`The video could not be fetched: ${fetched.detail}`);
    }
    return bookmark(link, platform, post, NOT_HAD[fetched.reason]);
  }
  // Reading what was fetched is T3.5's. Until then the import ends here.
  return bookmark(link, platform, post, fetched.files.length > 0 ? NOTES.fetched : NOTES.notInPost);
}

export const importFromVideo: ImportHandler = async (job, input, tools, work) => {
  if (job.stage === "translate") {
    return translateStage(work, tools);
  }
  if (job.stage === "details") {
    return detailsStage(work, tools);
  }
  const link = input.url ?? job.sourceUrl ?? "";
  const platform = input.platform ?? videoLink(link)?.platform ?? null;

  if (job.stage === "build") {
    const post = postIn(work);
    const source = post.text ?? "";
    try {
      const draft = await draftWithOrganizers(source, tools);
      return await afterBuild(
        {
          ...draft,
          sourceUrl: canonicalVideo(link) ?? link,
          sourceName: draft.sourceName ?? post.uploader?.slice(0, LIMITS.sourceNameLength) ?? null,
          imageUrl: pictureOf(post.picture),
        },
        source,
        tools,
        post.sites,
      );
    } catch (error) {
      // The rule thought the post held a recipe and the model found none: a
      // video, unlike pasted text, still has its link worth keeping.
      if (error instanceof PermanentImportError && error.code === "too_thin") {
        return bookmark(link, platform, post, NOTES.noRecipe);
      }
      throw error;
    }
  }

  if (job.stage === "download") {
    return downloadStage(job, link, platform, postIn(work), tools);
  }

  // The first stage, `post`.
  const fetcher = tools.fetcher ?? null;
  if (fetcher === null) {
    return bookmark(link, platform, null, NOTES.noFetcher);
  }
  const { probe } = await fetcher.probe(link);
  if (!probe.ok) {
    // A post with no video is a post of pictures, which are fetched instead.
    if (probe.reason === "no_video") {
      return new NextStage("download", { post: PICTURE_POST });
    }
    const passing =
      probe.reason === "failed" || probe.reason === "timeout" || probe.reason === "unavailable";
    if (passing && !isLastAttempt(job)) {
      throw new RetryableImportError(`The video could not be fetched: ${probe.detail}`);
    }
    return bookmark(link, platform, null, NOT_HAD[probe.reason]);
  }
  const post = postOf(probe.post);
  if (postHasRecipe(post.text)) {
    return new NextStage("build", { post });
  }
  return new NextStage("download", { post });
};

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
