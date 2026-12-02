import { z } from "zod";

/**
 * The video fetcher: yt-dlp in a Cloudflare Container, which the Worker asks
 * about a social-media post (docs/phase-3-plan.md §5). These are the shapes of
 * its answers. The program in `services/fetcher` writes them without this
 * package; the Worker checks every answer against them.
 */

/**
 * Why a post could not be had. The first eight are the fetcher's own; the
 * last is the Worker's, for an install with no fetcher or one that would not start.
 */
export const FetcherReason = z.enum([
  /** The platform turned the request away: a bot check, 403, 429. Final for this try. */
  "refused",
  /** The post needs a sign-in the fetcher does not have. */
  "sign_in",
  "private",
  /** The post is gone, or was never there. */
  "gone",
  /** The post has no video: pictures, or words alone. */
  "no_video",
  /** yt-dlp does not know the site. */
  "unsupported",
  "timeout",
  /** yt-dlp failed in a way that may pass. */
  "failed",
  /** There is no fetcher here, it would not start, or its answer did not fit. */
  "unavailable",
]);
export type FetcherReason = z.infer<typeof FetcherReason>;

/** What yt-dlp says about a post without downloading it. */
export const FetchedPost = z.object({
  /** The site as yt-dlp names it: "TikTok", "Instagram", "Youtube". */
  site: z.string().max(100),
  id: z.string().max(200),
  title: z.string().nullable(),
  /** The post's own text: a TikTok's caption, a Reel's, a YouTube video's description. */
  caption: z.string().max(20_000).nullable(),
  picture: z.string().max(4000).nullable(),
  seconds: z.int().min(0).nullable(),
  uploader: z.string().max(500).nullable(),
  /** Languages of subtitles someone wrote. */
  subtitles: z.array(z.string().max(40)).max(500),
  /** Languages of subtitles the platform made by itself, in the video's own language only. */
  autoSubtitles: z.array(z.string().max(40)).max(500),
  /**
   * The language the video is in, when the platform says. Defaults to null so
   * that an image older than the Worker, as during a deploy, still fits.
   */
  language: z.string().max(40).nullable().default(null),
  hasAudio: z.boolean(),
  hasVideo: z.boolean(),
  /** For a post of several items, how many. */
  items: z.int().min(0).nullable(),
});
export type FetchedPost = z.infer<typeof FetchedPost>;

/** The fetcher's answer about one post. `ytDlp` is the version that ran. */
export const FetcherProbe = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    ytDlp: z.string().max(40),
    milliseconds: z.int().min(0),
    post: FetchedPost,
  }),
  z.object({
    ok: z.literal(false),
    ytDlp: z.string().max(40),
    milliseconds: z.int().min(0),
    reason: FetcherReason,
    /** What went wrong, in yt-dlp's words, kept short. */
    detail: z.string().max(300),
  }),
]);
export type FetcherProbe = z.infer<typeof FetcherProbe>;

/** Body of `POST /fetcher/check`: one link to ask the fetcher about. */
export const FetcherCheckRequest = z.object({
  url: z.url({ protocol: /^https?$/ }).max(2000),
});
export type FetcherCheckRequest = z.infer<typeof FetcherCheckRequest>;

/**
 * Answer of `POST /fetcher/check`: what the fetcher said, and how long the
 * Worker waited for it to start. `startedIn` is null when it was already
 * running, or never started.
 */
export const FetcherCheckResponse = z.object({
  probe: FetcherProbe,
  startedIn: z.int().min(0).nullable(),
});
export type FetcherCheckResponse = z.infer<typeof FetcherCheckResponse>;
