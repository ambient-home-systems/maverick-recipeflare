import { mkdtemp, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createHandler, wantFrom } from "../src/app.ts";
import {
  DEADLINE_MS,
  download,
  frameTimes,
  KEEP_MS,
  languageOf,
  sweep,
  type Tools,
  type Want,
  wantsCookies,
} from "../src/download.ts";
import type { Run, RunResult } from "../src/run.ts";

let root = "";
let server: Server | null = null;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "fetches-"));
});
afterEach(async () => {
  server?.close();
  server = null;
  await rm(root, { recursive: true, force: true });
});

const ok: RunResult = { code: 0, stdout: "", stderr: "", timedOut: false };

/** Where yt-dlp was told to write: the `-o` template, with its extension filled in. */
const outOf = (args: string[], ext: string) =>
  (args[args.indexOf("-o") + 1] ?? "").replace("%(ext)s", ext);

/**
 * yt-dlp, ffmpeg and gallery-dl, standing in: each writes the files the real
 * one would, unless `refuse` names it, and remembers how it was asked.
 */
function programs(refuse: { what: string; stderr: string } | null = null) {
  const calls: { program: string; args: string[] }[] = [];
  const run: Run = async (program, args) => {
    calls.push({ program, args });
    const what =
      program === "ffmpeg"
        ? args.includes("segment")
          ? "split"
          : "frame"
        : program === "gallery-dl"
          ? "pictures"
          : args.includes("--write-subs")
            ? "subtitles"
            : args.includes("--extract-audio")
              ? "audio"
              : "video";
    if (refuse?.what === what) {
      return { code: 1, stdout: "", stderr: refuse.stderr, timedOut: false };
    }
    if (what === "subtitles") {
      await writeFile(outOf(args, "en-orig.vtt"), "WEBVTT\n\n00:00.000 --> 00:02.000\nTwo eggs\n");
    } else if (what === "audio") {
      await writeFile(outOf(args, "mp3"), "ID3 audio");
    } else if (what === "video") {
      await writeFile(outOf(args, "mp4"), "video");
    } else if (what === "split") {
      // Two pieces of ten minutes or less.
      const pattern = args.at(-1) ?? "";
      await writeFile(pattern.replace("%02d", "00"), "ID3 piece one");
      await writeFile(pattern.replace("%02d", "01"), "ID3 piece two");
    } else if (what === "frame") {
      await writeFile(args.at(-1) ?? "", "jpeg");
    } else {
      const dir = args[args.indexOf("--directory") + 1] ?? "";
      await import("node:fs/promises").then(({ mkdir }) => mkdir(dir, { recursive: true }));
      await writeFile(join(dir, "picture-1.jpg"), "one");
      await writeFile(join(dir, "picture-2.PNG"), "two");
    }
    return ok;
  };
  return { run, calls };
}

const tools = (run: Run, cookies: string | null = null): Tools => ({
  run,
  ytDlp: "yt-dlp",
  ffmpeg: "ffmpeg",
  galleryDl: "gallery-dl",
  cookies,
  root,
});

const WANT: Want = {
  url: "https://www.tiktok.com/@a_cook/video/7400000000000000001",
  subtitles: ["en-orig", "en"],
  audio: true,
  audioIfNoCaptions: false,
  frames: 3,
  pictures: false,
  seconds: 60,
};

describe("download", () => {
  it("fetches captions, audio and frames into the fetch's own directory, and deletes the video copy", async () => {
    const { run, calls } = programs();

    const answer = await download(tools(run), "2026.11.23", "fetch-0001", WANT);

    expect(answer).toMatchObject({ ok: true, id: "fetch-0001", cut: false });
    if (!answer.ok) {
      return;
    }
    expect(answer.files.map(({ name, kind, language }) => [name, kind, language])).toEqual([
      ["subs.en-orig.vtt", "subtitles", "en-orig"],
      ["audio-00.mp3", "audio", null],
      ["audio-01.mp3", "audio", null],
      ["frame-1.jpg", "frame", null],
      ["frame-2.jpg", "frame", null],
      ["frame-3.jpg", "frame", null],
    ]);
    const left = await readdir(join(root, "fetch-0001"));
    expect(left).not.toContain("video.mp4");
    // The whole audio is not kept beside its pieces.
    expect(left).not.toContain("audio.mp3");
    // Every program was given its link after "--", and the audio as mono MP3 up to the hour.
    for (const call of calls.filter((c) => c.program === "yt-dlp")) {
      expect(call.args.slice(-2)).toEqual(["--", WANT.url]);
    }
    // The audio whole, by yt-dlp itself, cut at the hour as it is made into MP3:
    // asked for a section, yt-dlp hands it to ffmpeg, which YouTube slows to playing speed.
    const audio = calls.find((call) => call.args.includes("--extract-audio"))?.args ?? [];
    expect(audio).toContain("ExtractAudio:-ac 1 -ar 16000 -t 3600");
    expect(audio).not.toContain("--download-sections");
    // A video under the hour is copied whole for its frames, for the same reason.
    const copy = calls.find((call) => call.args.includes("bv*[height<=480]/b[height<=480]/wv*/w"));
    expect(copy?.args).not.toContain("--download-sections");
  });

  it("copies only the first ten minutes of a video past the hour for its frames", async () => {
    const { run, calls } = programs();
    await download(tools(run), "v", "fetch-0012", { ...WANT, seconds: 5400 });
    const copy = calls.find((call) => call.args.includes("bv*[height<=480]/b[height<=480]/wv*/w"));
    expect(copy?.args).toContain("*0-600");
  });

  it("keeps inside its deadline, leaving out the frames when the audio took the time", async () => {
    let clock = 0;
    const { run: write, calls } = programs();
    const slow: Run = async (program, args, timeoutMs) => {
      if (args.includes("--extract-audio")) {
        // The audio is given the time it may have, and takes nine and a half minutes of it.
        expect(timeoutMs).toBe(360_000);
        clock += DEADLINE_MS - 30_000;
      }
      return write(program, args, timeoutMs);
    };

    const answer = await download({ ...tools(slow), now: () => clock }, "v", "fetch-0013", {
      ...WANT,
      subtitles: [],
    });

    expect(answer.ok && answer.files.map((file) => file.kind)).toEqual(["audio", "audio"]);
    expect(calls.some((call) => call.args.includes("bv*[height<=480]/b[height<=480]/wv*/w"))).toBe(
      false,
    );
  });

  it("says the audio was cut when the video runs past the hour", async () => {
    const answer = await download(tools(programs().run), "v", "fetch-0002", {
      ...WANT,
      subtitles: [],
      frames: 0,
      seconds: 5000,
    });
    expect(answer).toMatchObject({ ok: true, cut: true });
  });

  it("fails with the platform's reason when the audio is refused", async () => {
    const { run } = programs({
      what: "audio",
      stderr: "ERROR: [TikTok] 1: Unable to download webpage: HTTP Error 403: Forbidden",
    });

    expect(await download(tools(run), "v", "fetch-0003", WANT)).toMatchObject({
      ok: false,
      reason: "refused",
    });
  });

  it("fetches the audio when the captions it was asked for cannot be had, and not when they can", async () => {
    const want = { ...WANT, audio: false, audioIfNoCaptions: true, frames: 0 };
    // YouTube, 11 Dec 2026: captions listed, none handed over.
    const refusing = programs({ what: "subtitles", stderr: "ERROR: HTTP Error 429" });
    const without = await download(tools(refusing.run), "v", "fetch-0009", want);
    expect(without.ok && without.files.map((file) => file.kind)).toEqual(["audio", "audio"]);

    const giving = programs();
    const captioned = await download(tools(giving.run), "v", "fetch-0010", want);
    expect(captioned.ok && captioned.files.map((file) => file.kind)).toEqual(["subtitles"]);
    expect(giving.calls.some((call) => call.args.includes("--extract-audio"))).toBe(false);
  });

  it("fails with the platform's reason when the audio it fell back on is refused too", async () => {
    let asked = 0;
    const run: Run = async (_program, args) => {
      asked++;
      return args.includes("--extract-audio")
        ? { code: 1, stdout: "", stderr: "ERROR: HTTP Error 403: Forbidden", timedOut: false }
        : ok;
    };
    const answer = await download(tools(run), "v", "fetch-0011", {
      ...WANT,
      audio: false,
      audioIfNoCaptions: true,
      frames: 0,
    });
    expect(asked).toBe(2);
    expect(answer).toMatchObject({ ok: false, reason: "refused" });
  });

  it("keeps the audio whole, as one piece, when it cannot be split", async () => {
    const { run } = programs({ what: "split", stderr: "ffmpeg failed" });

    const answer = await download(tools(run), "v", "fetch-0008", { ...WANT, frames: 0 });

    expect(
      answer.ok && answer.files.filter((file) => file.kind === "audio").map((file) => file.name),
    ).toEqual(["audio-00.mp3"]);
  });

  it("goes on without frames when the video copy cannot be had", async () => {
    const { run } = programs({ what: "video", stderr: "ERROR: something" });

    const answer = await download(tools(run), "v", "fetch-0004", WANT);

    expect(answer.ok && answer.files.map((file) => file.kind)).toEqual([
      "subtitles",
      "audio",
      "audio",
    ]);
  });

  it("fetches a picture post's pictures with gallery-dl, as flat names", async () => {
    const { run, calls } = programs();

    const answer = await download(tools(run), "v", "fetch-0005", {
      ...WANT,
      url: "https://www.instagram.com/p/C0ffeeTin_1/",
      subtitles: [],
      audio: false,
      frames: 0,
      pictures: true,
    });

    expect(answer.ok && answer.files.map(({ name, kind }) => [name, kind])).toEqual([
      ["picture-1.jpg", "picture"],
      ["picture-2.png", "picture"],
    ]);
    expect(calls[0]?.args.slice(-2)).toEqual(["--", "https://www.instagram.com/p/C0ffeeTin_1/"]);
  });

  it("signs in with the cookies for Instagram only", async () => {
    const insta = programs();
    await download(tools(insta.run, "/tmp/c.txt"), "v", "fetch-0006", {
      ...WANT,
      url: "https://www.instagram.com/reel/C0ffeeTin_1/",
    });
    expect(
      insta.calls.every((call) => call.program === "ffmpeg" || call.args.includes("--cookies")),
    ).toBe(true);

    const tiktok = programs();
    await download(tools(tiktok.run, "/tmp/c.txt"), "v", "fetch-0007", WANT);
    expect(tiktok.calls.some((call) => call.args.includes("--cookies"))).toBe(false);
  });
});

describe("the rules beside it", () => {
  it("spreads frames through the video, and through the first ten minutes of a long one", () => {
    expect(frameTimes(3, 60)).toEqual([10, 30, 50]);
    expect(frameTimes(2, 7200)).toEqual([150, 450]);
    expect(frameTimes(0, 60)).toEqual([]);
  });

  it("reads a caption file's language from its name", () => {
    expect(languageOf("subs.en-orig.vtt")).toBe("en-orig");
    expect(languageOf("subs.en_US.vtt")).toBe("en_US");
    expect(languageOf("audio.mp3")).toBeNull();
  });

  it("knows which links the cookies are for", () => {
    expect(wantsCookies("https://www.instagram.com/reel/abc/")).toBe(true);
    expect(wantsCookies("https://www.tiktok.com/@a/video/1")).toBe(false);
    expect(wantsCookies("https://instagram.com.example.net/")).toBe(false);
  });

  it("takes only what a fetch may ask for", () => {
    expect(
      wantFrom({
        url: "https://youtu.be/abc",
        subtitles: ["en", "../../etc", 7],
        audio: true,
        audioIfNoCaptions: "yes",
        frames: 99,
        pictures: "yes",
        seconds: -1,
      }),
    ).toEqual({
      url: "https://youtu.be/abc",
      subtitles: ["en"],
      audio: true,
      audioIfNoCaptions: false,
      frames: 12,
      pictures: false,
      seconds: null,
    });
    expect(wantFrom({ url: "file:///etc/passwd", audio: true })).toBeNull();
  });

  it("sweeps away a fetch left behind, and keeps a new one", async () => {
    const old = join(root, "fetch-old0");
    const fresh = join(root, "fetch-new0");
    for (const dir of [old, fresh]) {
      await import("node:fs/promises").then(({ mkdir }) => mkdir(dir));
    }
    const then = new Date(Date.now() - KEEP_MS - 60_000);
    await utimes(old, then, then);

    await sweep(root);

    expect(await readdir(root)).toEqual(["fetch-new0"]);
  });
});

describe("the fetcher's file answers", () => {
  async function serve(): Promise<string> {
    const handler = createHandler({
      run: programs().run,
      ytDlp: "yt-dlp",
      root,
      newId: () => "fetch-0100",
    });
    const listening = createServer((request, response) => void handler(request, response));
    server = listening;
    await new Promise<void>((resolve) => listening.listen(0, "127.0.0.1", resolve));
    return `http://127.0.0.1:${(listening.address() as AddressInfo).port}`;
  }

  it("fetches, serves each file, and forgets them when told", async () => {
    const base = await serve();

    const fetched = await fetch(`${base}/fetch`, { method: "POST", body: JSON.stringify(WANT) });
    expect(await fetched.json()).toMatchObject({ ok: true, id: "fetch-0100" });

    const audio = await fetch(`${base}/files/fetch-0100/audio-00.mp3`);
    expect(audio.status).toBe(200);
    expect(audio.headers.get("content-length")).toBe("13");
    expect(await audio.text()).toBe("ID3 piece one");

    expect((await fetch(`${base}/files/fetch-0100`, { method: "DELETE" })).status).toBe(204);
    expect((await fetch(`${base}/files/fetch-0100/audio-00.mp3`)).status).toBe(404);
  });

  it("serves nothing outside a fetch's directory", async () => {
    const base = await serve();
    await writeFile(join(dirname(root), "secret.txt"), "no").catch(() => {});

    for (const path of [
      "/files/fetch-0100/..%2Fsecret.txt",
      "/files/..%2F..%2Fetc/passwd",
      "/files/fetch-0100/.hidden",
      "/files/UPPER_case/audio.mp3",
    ]) {
      expect((await fetch(`${base}${path}`)).status).toBe(404);
    }
  });
});
