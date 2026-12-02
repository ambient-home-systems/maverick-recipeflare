import { describe, expect, it } from "vitest";
import { detailOf, ownAutoSubtitles, postOf, probe, probeArgs, reasonFor } from "../src/probe.ts";
import type { Run, RunResult } from "../src/run.ts";

/** A yt-dlp that answers as it is told, and remembers what it was asked. */
function standIn(result: Partial<RunResult>) {
  const calls: { program: string; args: string[] }[] = [];
  const run: Run = async (program, args) => {
    calls.push({ program, args });
    return { code: 0, stdout: "", stderr: "", timedOut: false, ...result };
  };
  return { run, calls };
}

// Invented posts, shaped as yt-dlp prints them. No real post's text.
const TIKTOK = {
  extractor_key: "TikTok",
  id: "7400000000000000001",
  title: "Weeknight noodles",
  description:
    "Weeknight noodles\n200 g noodles\n2 tbsp soy sauce\n1. Boil the noodles.\n2. Toss with the sauce.",
  thumbnail: "https://example.com/cover.jpg",
  duration: 41.6,
  uploader: "a_cook",
  subtitles: {},
  automatic_captions: { "eng-US": [] },
  formats: [
    { format_id: "a", acodec: "aac", vcodec: "none" },
    { format_id: "v", acodec: "aac", vcodec: "h264" },
  ],
};

describe("postOf", () => {
  it("reads a video's metadata", () => {
    expect(postOf(TIKTOK)).toEqual({
      site: "TikTok",
      id: "7400000000000000001",
      title: "Weeknight noodles",
      caption: TIKTOK.description,
      picture: "https://example.com/cover.jpg",
      seconds: 42,
      uploader: "a_cook",
      subtitles: [],
      autoSubtitles: ["eng-US"],
      language: null,
      hasAudio: true,
      hasVideo: true,
      items: null,
    });
  });

  it("keeps a video's own subtitles and not YouTube's translations into every language", () => {
    const every = Object.fromEntries(
      ["aa", "ab", "af", "de", "de-orig", "en", "en-orig", "fr", "zu", "zh-Hans"].map((l) => [
        l,
        [],
      ]),
    );
    const post = postOf({ id: "abc", language: "en", automatic_captions: every });
    expect(post.autoSubtitles).toEqual(["de", "en"]);
    expect(post.language).toBe("en");
  });

  it("describes a post of several items by its first, and counts them", () => {
    const post = postOf({
      extractor_key: "Instagram",
      id: "C0ffee",
      _type: "playlist",
      description: "A tray bake",
      entries: [
        { id: "1", duration: 12, formats: [{ acodec: "none", vcodec: "h264" }] },
        { id: "2" },
      ],
    });
    expect(post).toMatchObject({
      site: "Instagram",
      caption: "A tray bake",
      seconds: 12,
      items: 2,
    });
    expect(post).toMatchObject({ hasAudio: false, hasVideo: true });
  });

  it("says nothing it was not told", () => {
    expect(postOf({ id: "x", description: "   " })).toMatchObject({
      site: "unknown",
      title: null,
      caption: null,
      picture: null,
      seconds: null,
      hasAudio: false,
      hasVideo: false,
    });
  });

  it("cuts a very long caption", () => {
    expect(postOf({ description: "a".repeat(30_000) }).caption).toHaveLength(20_000);
  });
});

describe("ownAutoSubtitles", () => {
  const many = Object.fromEntries(
    ["aa", "ab", "af", "ak", "am", "ar", "as", "ay", "az", "en", "en-GB", "fr"].map((l) => [l, []]),
  );

  it("keeps the video's language from a long list with no -orig mark", () => {
    expect(ownAutoSubtitles(many, "en")).toEqual(["en", "en-GB"]);
  });

  it("keeps a short list as it is", () => {
    expect(ownAutoSubtitles({ "eng-US": [] }, null)).toEqual(["eng-US"]);
  });

  it("keeps no more than ten when nothing says which is the video's own", () => {
    expect(ownAutoSubtitles(many, null)).toHaveLength(10);
  });

  it("has none to keep when there are none", () => {
    expect(ownAutoSubtitles(undefined, "en")).toEqual([]);
  });
});

describe("reasonFor", () => {
  it.each([
    ["ERROR: [youtube] abc: Sign in to confirm you’re not a bot. Use --cookies", "refused"],
    ["ERROR: [youtube] abc: Sign in to confirm your age. Use --cookies", "sign_in"],
    [
      "ERROR: [Instagram] C0: Requested content is not available, rate-limit reached or login required",
      "sign_in",
    ],
    ["ERROR: [TikTok] 74: Unable to download webpage: HTTP Error 403: Forbidden", "refused"],
    ["ERROR: unable to download: HTTP Error 429: Too Many Requests", "refused"],
    ["ERROR: [youtube] abc: Private video. Sign in if you've been granted access", "private"],
    ["ERROR: [Facebook] 1: This video is private", "private"],
    ["ERROR: [Instagram] C0: There is no video in this post", "no_video"],
    ["ERROR: Unsupported URL: https://example.com/recipe", "unsupported"],
    ["ERROR: [youtube] abc: Video unavailable", "gone"],
    ["ERROR: [TikTok] 74: Unable to extract webpage video data", "failed"],
  ])("%s is %s", (stderr, reason) => {
    expect(reasonFor(stderr)).toBe(reason);
  });
});

describe("detailOf", () => {
  it("keeps the last error, without its prefix", () => {
    expect(detailOf("[youtube] abc: Downloading\nERROR: [youtube] abc: Video unavailable\n")).toBe(
      "[youtube] abc: Video unavailable",
    );
  });

  it("falls back to the last line, kept short", () => {
    expect(detailOf(`${"x".repeat(400)}\n`)).toHaveLength(300);
  });
});

describe("probe", () => {
  it("asks yt-dlp for metadata only, with the link after --", async () => {
    const { run, calls } = standIn({ stdout: JSON.stringify(TIKTOK) });
    const answer = await probe(run, "yt-dlp", "2026.11.23", "https://www.tiktok.com/@a/video/74");
    expect(answer).toMatchObject({ ok: true, ytDlp: "2026.11.23", post: { site: "TikTok" } });
    expect(calls[0]?.args).toContain("--skip-download");
    expect(calls[0]?.args.slice(-2)).toEqual(["--", "https://www.tiktok.com/@a/video/74"]);
    expect(probeArgs("-x").slice(-2)).toEqual(["--", "-x"]);
  });

  it("says why a post could not be had", async () => {
    const { run } = standIn({ code: 1, stderr: "ERROR: [youtube] abc: Video unavailable\n" });
    expect(await probe(run, "yt-dlp", "v", "https://youtu.be/abc")).toMatchObject({
      ok: false,
      reason: "gone",
      detail: "[youtube] abc: Video unavailable",
    });
  });

  it("gives up on yt-dlp when it takes too long", async () => {
    const { run } = standIn({ code: null, timedOut: true });
    expect(await probe(run, "yt-dlp", "v", "https://youtu.be/abc")).toMatchObject({
      ok: false,
      reason: "timeout",
    });
  });

  it("treats an answer that is not JSON as a failure", async () => {
    const { run } = standIn({ stdout: "not json" });
    expect(await probe(run, "yt-dlp", "v", "https://youtu.be/abc")).toMatchObject({
      ok: false,
      reason: "failed",
    });
  });
});
