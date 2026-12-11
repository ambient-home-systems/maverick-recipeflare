import {
  canonicalVideo,
  FetchedFile,
  type FetchedPost,
  type FetcherReason,
  type FetcherWant,
  fromTheVideo,
  LIMITS,
  looksEnglish,
  namedSites,
  postHasRecipe,
  RecipeDraft,
  type VideoPlatform,
  videoLink,
  videoSource,
} from "@recipeflare/schema";
import { AiFailure } from "../ai/failure";
import { FRAMES_PROMPT, LISTEN_VERSION } from "../ai/prompts";
import type { AiImage } from "../ai/runner";
import { listFoods } from "../db/lists";
import { importMediaKey, keepImportMedia } from "../media";
import { doubtsAbout, type StepsFrom } from "./build";
import { captionsText } from "./captions";
import { afterBuild, detailsStage } from "./details";
import { heardDoubts } from "./heard";
import { draftWithOrganizers } from "./organizers";
import { CardReading } from "./photo";
import {
  type ImportHandler,
  type ImportTools,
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
 * `import-media/<job>/`. Then each ten-minute piece of audio is listened to,
 * one `listen:<n>` stage each, so that a retry goes on from the piece that
 * failed; the frames or pictures are read for the words on screen (`frames`);
 * and `build` writes the recipe up from everything gathered, each part
 * labelled. A line only the sound has, or an amount the video says otherwise,
 * is marked for review (`heardDoubts()`).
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
  nothingFromVideo:
    "Nothing was said in the video, and no words were seen on screen, so there was nothing in the video to read a recipe from.",
  noRecipeInVideo:
    "No recipe could be read from what was said and seen in the video, which is beside it.",
  noFetcher:
    "Videos cannot be read on this install. If the post's text holds the recipe, paste it on the Add page.",
  nothingFetched:
    "Nothing could be fetched from the video itself, neither its captions, its sound nor its pictures, and no recipe could be read from the post's text, which is beside it.",
};

/** How every bookmark's note ends, after why it is one. The import report takes it off (`importJobs.ts`). */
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
    return {
      subtitles: [],
      audio: false,
      audioIfNoCaptions: false,
      frames: 0,
      pictures: true,
      seconds: null,
    };
  }
  const subtitles = captionsFor(post);
  return {
    subtitles,
    // The captions are what was said; without them the audio is listened to.
    audio: subtitles.length === 0 && post.hasAudio,
    // A platform that lists captions does not always hand them over: then the audio.
    audioIfNoCaptions: subtitles.length > 0 && post.hasAudio,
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

/**
 * The bookmark of a video: its title, link and picture, and why it is no more.
 * Beside it in review go the words it was read from: the post's text, or, once
 * the video was fetched, every part of it, labelled, so that the cook can see
 * what was heard and seen and found to hold no recipe.
 */
function bookmark(
  link: string,
  platform: VideoPlatform | null,
  post: Post | null,
  note: string,
  words: string | null = post?.text ?? null,
) {
  const name = platform ? PLATFORM_NAMES[platform] : null;
  const title = post?.title ?? (name ? `${name} video` : "Video");
  const draft = RecipeDraft.parse({
    title: title.slice(0, LIMITS.titleLength),
    sourceUrl: canonicalVideo(link) ?? link,
    sourceName: post?.uploader?.slice(0, LIMITS.sourceNameLength) ?? name,
    imageUrl: pictureOf(post?.picture ?? null),
  });
  return new LinkOnly(draft, `${note}${AS_LINK}`, words, post?.sites ?? []);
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
  const gathered: Gathered = { files: fetched.files, cut: fetched.cut, heard: [], screen: null };
  return new NextStage(nextStage(gathered), { post, ...gathered });
}

/** What the stages after `download` gather, kept in `work` beside the post. */
type Gathered = {
  files: FetchedFile[];
  /** True when the audio ran past the hour and was cut there. */
  cut: boolean;
  /** What each piece of audio said, in order, as far as it has been listened to. */
  heard: string[];
  /** The words on screen, once the frames were read; null before. */
  screen: { text: string; unsure: { words: string; why: string }[] } | null;
};

function gatheredIn(work: Record<string, unknown>): Gathered {
  const files = FetchedFile.array().safeParse(work.files);
  const screen = work.screen as Gathered["screen"] | undefined;
  return {
    files: files.success ? files.data : [],
    cut: work.cut === true,
    heard: strings(work.heard),
    screen:
      screen && typeof screen.text === "string"
        ? { text: screen.text, unsure: Array.isArray(screen.unsure) ? screen.unsure : [] }
        : null,
  };
}

const pieces = (gathered: Gathered) =>
  gathered.files
    .filter((file) => file.kind === "audio")
    .map((file) => file.name)
    .sort();
const pictures = (gathered: Gathered) =>
  gathered.files.filter((file) => file.kind === "frame" || file.kind === "picture");

/** The stage that comes next: the next piece to listen to, then the words on screen, then the write-up. */
function nextStage(gathered: Gathered): string {
  if (gathered.heard.length < pieces(gathered).length) {
    return `listen:${gathered.heard.length + 1}`;
  }
  if (gathered.screen === null && pictures(gathered).length > 0) {
    return "frames";
  }
  return "build";
}

/** A ten-minute piece of audio may take a while to write down. */
const LISTEN_TIMEOUT_MS = 180_000;
/** Reading pictures is the slowest thing a model is asked, as for a card. */
const FRAMES_TIMEOUT_MS = 180_000;

async function mediaBytes(media: R2Bucket, jobId: string, name: string): Promise<Uint8Array> {
  const file = await media.get(importMediaKey(jobId, name));
  if (!file) {
    // Gone: older than the seven days media is kept, or removed. Fetch it again.
    throw new RetryableImportError(`What the video had (${name}) is no longer kept.`);
  }
  return new Uint8Array(await file.arrayBuffer());
}

/** `listen:<n>`: the n-th piece of audio, written down. One piece a stage. */
async function listenStage(
  job: Parameters<ImportHandler>[0],
  post: Post,
  gathered: Gathered,
  tools: Parameters<ImportHandler>[2],
) {
  const number = Number(job.stage?.slice("listen:".length));
  const name = pieces(gathered)[number - 1];
  if (name === undefined || number !== gathered.heard.length + 1) {
    // A message for a piece already listened to, or none: go on from where the work is.
    return new NextStage(nextStage(gathered), { post, ...gathered });
  }
  const audio = await mediaBytes(tools.env.MEDIA, job.id, name);
  const answer = await tools.ai.transcribe({
    audio,
    language: post.language,
    promptVersion: LISTEN_VERSION,
    timeoutMs: LISTEN_TIMEOUT_MS,
  });
  const next = { ...gathered, heard: [...gathered.heard, answer.value.text] };
  return new NextStage(nextStage(next), { post, ...next });
}

const pictureType = (name: string) =>
  name.endsWith(".png") ? "image/png" : name.endsWith(".webp") ? "image/webp" : "image/jpeg";

/** `frames`: the words shown in the frames, or in a post's pictures, copied as written. */
async function framesStage(
  job: Parameters<ImportHandler>[0],
  post: Post,
  gathered: Gathered,
  tools: Parameters<ImportHandler>[2],
) {
  const shown = pictures(gathered);
  const images: AiImage[] = [];
  for (const file of shown) {
    images.push({
      type: pictureType(file.name),
      bytes: await mediaBytes(tools.env.MEDIA, job.id, file.name),
    });
  }
  const ask = (some: AiImage[]) =>
    tools.ai.run({
      task: "read",
      promptVersion: FRAMES_PROMPT.version,
      system: FRAMES_PROMPT.system,
      prompt:
        some.length === 1
          ? "One picture from a cooking video or a post."
          : `${some.length} pictures from a cooking video or a post, in order.`,
      images: some,
      schema: CardReading,
      schemaName: "screen_reading",
      timeoutMs: FRAMES_TIMEOUT_MS,
    });
  let readings: CardReading[];
  try {
    readings = [(await ask(images)).value];
  } catch (error) {
    // A model that will not take every picture in one message is shown them one at a time.
    if (!(error instanceof AiFailure && error.reason === "request" && images.length > 1)) {
      throw error;
    }
    readings = [];
    for (const image of images) {
      readings.push((await ask([image])).value);
    }
  }
  const screen = {
    text: readings
      .filter((reading) => reading.readable)
      .flatMap((reading) => reading.sides)
      .filter((side) => side.trim() !== "")
      .join("\n\n"),
    unsure: readings.flatMap((reading) => reading.unsure),
  };
  const next = { ...gathered, screen };
  return new NextStage(nextStage(next), { post, ...next });
}

/** The captions of the video, as one text, from the file in its own language: the first fetched. */
async function captionsOf(
  job: Parameters<ImportHandler>[0],
  gathered: Gathered,
  tools: Parameters<ImportHandler>[2],
): Promise<string> {
  const file = gathered.files.find((one) => one.kind === "subtitles");
  if (file === undefined) {
    return "";
  }
  return captionsText(
    new TextDecoder().decode(await mediaBytes(tools.env.MEDIA, job.id, file.name)),
  );
}

/**
 * How a video's steps are got: written when its words include what was said
 * or shown in it, copied as written when they are its post text alone (Phase 3
 * plan, decision 15). Speech copied as it was said made a pile of chatter for
 * steps, and words on screen come a few at a time.
 */
async function stepsFrom(source: string, tools: ImportTools): Promise<StepsFrom> {
  if (!fromTheVideo(source)) {
    return { by: "copied" };
  }
  const foods = (await listFoods(tools.env.DB)).map((food) =>
    [food.name, food.pluralName ?? "", ...food.aliases].filter((form) => form.trim() !== ""),
  );
  return { by: "written", foods };
}

/** Said when only the first hour of a long video was listened to. */
export const CUT_DOUBT = "The video runs past an hour; only its first hour was listened to.";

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
    const gathered = gatheredIn(work);
    const captions = await captionsOf(job, gathered, tools);
    const heard = gathered.heard.join("\n");
    const screen = gathered.screen?.text ?? "";
    const source = videoSource({ post: post.text, captions, heard, screen });
    if (source.trim() === "") {
      return bookmark(link, platform, post, NOTES.nothingFromVideo);
    }
    try {
      const draft = await draftWithOrganizers(source, tools, await stepsFrom(source, tools));
      const doubts = [
        ...draft.doubts,
        ...heardDoubts(draft, `${post.text ?? ""}\n${screen}`, `${captions}\n${heard}`),
        ...doubtsAbout(draft, gathered.screen?.unsure ?? []),
        ...(gathered.cut ? [{ where: "title", why: CUT_DOUBT }] : []),
      ];
      return await afterBuild(
        {
          ...draft,
          doubts,
          sourceUrl: canonicalVideo(link) ?? link,
          sourceName: draft.sourceName ?? post.uploader?.slice(0, LIMITS.sourceNameLength) ?? null,
          imageUrl: pictureOf(post.picture),
        },
        source,
        tools,
        post.sites,
      );
    } catch (error) {
      // A model found no recipe in what the video gave: its link is still worth keeping.
      if (error instanceof PermanentImportError && error.code === "too_thin") {
        // The rule took the post's text for a recipe and the model found none in
        // it: the video has not been fetched yet, so it is now (plan §4.2). A
        // wrong "yes" costs one model call, never the video.
        if (!Array.isArray(work.files)) {
          return new NextStage("download", { post });
        }
        // Which of three it was: the video gave words that hold no recipe, the
        // video gave no words, or the fetch brought back nothing at all.
        if (fromTheVideo(source)) {
          return bookmark(link, platform, post, NOTES.noRecipeInVideo, source);
        }
        return bookmark(
          link,
          platform,
          post,
          gathered.files.length > 0 ? NOTES.nothingFromVideo : NOTES.nothingFetched,
        );
      }
      throw error;
    }
  }

  if (job.stage?.startsWith("listen:")) {
    return listenStage(job, postIn(work), gatheredIn(work), tools);
  }
  if (job.stage === "frames") {
    return framesStage(job, postIn(work), gatheredIn(work), tools);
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
