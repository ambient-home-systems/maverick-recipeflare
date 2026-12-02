// What yt-dlp says about a post, without downloading it: the post's own
// metadata, or why it could not be had. This is the answer the Worker checks
// against `FetcherProbe` in @recipeflare/schema; the two must agree.

import type { Run } from "./run.ts";

/** Why a post could not be had. The Worker's words for each are in the shared schema. */
export type Reason =
  /** The platform turned the request away: a bot check, 403, 429. Final for this try. */
  | "refused"
  /** The post needs a sign-in the fetcher does not have. */
  | "sign_in"
  | "private"
  /** The post is gone, or was never there. */
  | "gone"
  /** A post with no video in it: pictures, or text alone. */
  | "no_video"
  /** yt-dlp does not know the site. */
  | "unsupported"
  | "timeout"
  /** Anything else: yt-dlp failed in a way that may pass. */
  | "failed";

export type Post = {
  /** The site as yt-dlp names it: "TikTok", "Instagram", "Youtube". */
  site: string;
  id: string;
  title: string | null;
  /** The post's own text: a TikTok's caption, a Reel's, a YouTube video's description. */
  caption: string | null;
  picture: string | null;
  seconds: number | null;
  uploader: string | null;
  /** Languages of subtitles that someone wrote. */
  subtitles: string[];
  /**
   * Languages of subtitles the platform made by itself, in the video's own
   * language only. YouTube also offers a machine translation into every
   * language it knows; those are left out.
   */
  autoSubtitles: string[];
  /** The language the video is in, when the platform says. */
  language: string | null;
  hasAudio: boolean;
  hasVideo: boolean;
  /** For a post of several items, how many. */
  items: number | null;
};

export type Probe =
  | { ok: true; ytDlp: string; milliseconds: number; post: Post }
  | { ok: false; ytDlp: string; milliseconds: number; reason: Reason; detail: string };

/** How long one probe may take before it is given up on. */
export const PROBE_TIMEOUT_MS = 90_000;

/** The longest caption passed on: far more than any recipe. */
const CAPTION_LIMIT = 20_000;

/** The words yt-dlp uses, tried in order: the first that matches decides. */
const REASONS: [RegExp, Reason][] = [
  // YouTube's bot check also says to use cookies, so it is looked for first.
  [/not a bot/i, "refused"],
  [
    /rate-limit reached or login required|log ?in required|requires? (a )?log ?in|you need to log ?in|use --cookies|cookies (are|is) (needed|required)|this content isn'?t available/i,
    "sign_in",
  ],
  [/http error 403|http error 429|too many requests|rate.?limit|blocked/i, "refused"],
  [/private (video|account|post)|this (video|post|account) is private/i, "private"],
  [/there is no video in this post|no video formats found|no video could be found/i, "no_video"],
  [/unsupported url/i, "unsupported"],
  [
    /video unavailable|http error 404|has been removed|no longer available|does not exist|not found/i,
    "gone",
  ],
];

/** The reason for a failure, from what yt-dlp printed. */
export function reasonFor(stderr: string): Reason {
  for (const [pattern, reason] of REASONS) {
    if (pattern.test(stderr)) {
      return reason;
    }
  }
  return "failed";
}

/** The line that says what went wrong, without yt-dlp's prefix, kept short. */
export function detailOf(stderr: string): string {
  const lines = stderr
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
  const error = lines.findLast((line) => line.startsWith("ERROR:")) ?? lines.at(-1) ?? "";
  return error.replace(/^ERROR:\s*/, "").slice(0, 300);
}

type Info = Record<string, unknown>;

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : null;

const languages = (value: unknown): string[] =>
  value !== null && typeof value === "object" ? Object.keys(value).sort() : [];

/**
 * Subtitles a platform made by itself, in the video's own language. YouTube
 * marks those `<lang>-orig` beside a translation into every other language;
 * when it does, only they are kept, without the mark. A platform that marks
 * none (TikTok makes one or two) keeps its own.
 */
export function ownAutoSubtitles(value: unknown, language: string | null): string[] {
  const all = languages(value);
  const original = all.filter((lang) => lang.endsWith("-orig")).map((lang) => lang.slice(0, -5));
  if (original.length > 0) {
    return original;
  }
  if (all.length > 10 && language !== null) {
    return all.filter((lang) => lang === language || lang.startsWith(`${language}-`));
  }
  return all.slice(0, 10);
}

const formats = (info: Info): Info[] =>
  Array.isArray(info.formats) ? info.formats.filter((f): f is Info => typeof f === "object") : [];

/** A format has a stream of a kind when yt-dlp names a codec for it, or does not say it has none. */
const has = (info: Info, codec: "acodec" | "vcodec"): boolean =>
  formats(info).some((format) => format[codec] !== "none" && format[codec] !== undefined) ||
  (formats(info).length === 0 && info[codec] !== undefined && info[codec] !== "none");

/** The post, from yt-dlp's JSON. A list of items is described by its first. */
export function postOf(info: Info): Post {
  const entries = Array.isArray(info.entries)
    ? info.entries.filter((e): e is Info => typeof e === "object" && e !== null)
    : null;
  const first = entries?.[0] ?? info;
  const caption = text(info.description) ?? text(first.description);
  const language = text(first.language) ?? text(info.language);
  return {
    site: text(info.extractor_key) ?? text(first.extractor_key) ?? "unknown",
    id: text(info.id) ?? text(first.id) ?? "",
    title: text(info.title) ?? text(first.title),
    caption: caption === null ? null : caption.slice(0, CAPTION_LIMIT),
    picture: text(info.thumbnail) ?? text(first.thumbnail),
    seconds: typeof first.duration === "number" ? Math.round(first.duration) : null,
    uploader: text(info.uploader) ?? text(info.channel) ?? text(first.uploader),
    subtitles: languages(first.subtitles),
    autoSubtitles: ownAutoSubtitles(first.automatic_captions, language),
    language,
    hasAudio: has(first, "acodec"),
    hasVideo: has(first, "vcodec"),
    items: entries === null ? null : entries.length,
  };
}

/** The arguments for reading a post's metadata. The link comes last, after `--`, so it is never read as an option. */
export function probeArgs(url: string, cookies: string[] = []): string[] {
  return [
    "--dump-single-json",
    "--skip-download",
    "--no-playlist",
    "--no-warnings",
    "--no-progress",
    "--socket-timeout",
    "20",
    ...cookies,
    "--",
    url,
  ];
}

/** Asks yt-dlp about one post. Never throws: a failure is an answer. */
export async function probe(
  run: Run,
  ytDlp: string,
  version: string,
  url: string,
  cookies: string[] = [],
): Promise<Probe> {
  const started = Date.now();
  const result = await run(ytDlp, probeArgs(url, cookies), PROBE_TIMEOUT_MS);
  const milliseconds = Date.now() - started;
  if (result.timedOut) {
    return {
      ok: false,
      ytDlp: version,
      milliseconds,
      reason: "timeout",
      detail: "yt-dlp took too long",
    };
  }
  if (result.code === 0) {
    try {
      const info: unknown = JSON.parse(result.stdout);
      if (info !== null && typeof info === "object") {
        return { ok: true, ytDlp: version, milliseconds, post: postOf(info as Info) };
      }
    } catch {
      // Falls through: an answer that is not JSON is a failure like any other.
    }
    return {
      ok: false,
      ytDlp: version,
      milliseconds,
      reason: "failed",
      detail: "yt-dlp's answer was not JSON",
    };
  }
  return {
    ok: false,
    ytDlp: version,
    milliseconds,
    reason: reasonFor(result.stderr),
    detail: detailOf(result.stderr),
  };
}
