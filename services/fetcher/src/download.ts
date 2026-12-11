// Fetching what a video import reads (docs/phase-3-plan.md §4.2, the
// `download` stage): the captions on the video in its own language, its audio
// as mono MP3, a few frames for the words on screen, or a picture post's
// pictures. Files are written under one directory a fetch owns, served to the
// Worker once, and deleted. The answer is the shape the Worker checks against
// `FetcherDownload` in @recipeflare/schema.

import { mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { detailOf, type Reason, reasonFor } from "./probe.ts";
import type { Run } from "./run.ts";

export type Want = {
  url: string;
  /** Languages of captions to fetch, the video's own first. Empty for none. */
  subtitles: string[];
  audio: boolean;
  /**
   * The audio, when none of the captions asked for could be had. A platform
   * that lists captions does not always hand them over (YouTube, 11 Dec 2026),
   * and without them the audio is the only way to what was said.
   */
  audioIfNoCaptions: boolean;
  /** How many frames, spread through the video. Nought for none. */
  frames: number;
  /** A post of pictures: fetch its pictures with gallery-dl. */
  pictures: boolean;
  /** The video's length, when the probe said, for where to take frames. */
  seconds: number | null;
};

export type FileKind = "subtitles" | "audio" | "frame" | "picture";
export type Fetched = { name: string; kind: FileKind; bytes: number; language: string | null };

export type Download =
  | {
      ok: true;
      ytDlp: string;
      milliseconds: number;
      /** Which fetch the files belong to, for `/files/<id>/<name>`. */
      id: string;
      files: Fetched[];
      /** True when the audio was cut at the hour. */
      cut: boolean;
    }
  | { ok: false; ytDlp: string; milliseconds: number; reason: Reason; detail: string };

/** The most audio fetched: an hour (decision 9 of the plan). */
export const AUDIO_SECONDS = 3600;
/** The audio is handed over in pieces this long, one transcription each. */
export const PIECE_SECONDS = 600;
/** Frames are taken from at most the first ten minutes: the video is downloaded for them. */
export const FRAME_SECONDS = 600;
/**
 * A video up to this long is copied whole for its frames. Longer, only its
 * first ten minutes are asked for, which yt-dlp hands to ffmpeg, and YouTube
 * lets ffmpeg have a video at about the speed it plays (11 Dec 2026).
 */
export const WHOLE_COPY_SECONDS = 3600;
/**
 * The most one fetch may take, inside the Worker's wait for it (`DOWNLOAD_MS`
 * in `apps/worker/src/fetcher/index.ts`, eleven minutes). The frames are an
 * extra, so they are what is left out when the time runs short.
 */
export const DEADLINE_MS = 10 * 60_000;
/** The most pictures taken from one post. */
export const MOST_PICTURES = 10;

const SUBTITLES_MS = 60_000;
const AUDIO_MS = 360_000;
const VIDEO_MS = 240_000;
const FRAME_MS = 30_000;
const PICTURES_MS = 120_000;

/** Where every fetch keeps its files, one directory each. */
export const FETCH_ROOT = "/tmp/fetches";

/** A fetch's ID, as it appears in a file's address: letters, digits and dashes only. */
export const FETCH_ID = /^[a-z0-9-]{8,64}$/;
/** A file's name, as this program writes them: no path, nothing hidden. */
export const FILE_NAME = /^[a-z0-9][a-z0-9._-]{0,80}$/i;

export type Tools = {
  run: Run;
  ytDlp: string;
  ffmpeg: string;
  galleryDl: string;
  /** The cookies file to sign in to Instagram with, when there is one. */
  cookies: string | null;
  root: string;
  /** The time, for the fetch's deadline. Tests stand in for it. */
  now?: () => number;
};

/** Whether a link is on a site the cookies are for: Instagram only (decision 4). */
export const wantsCookies = (url: string) =>
  /^https?:\/\/([a-z0-9-]+\.)*instagram\.com\//i.test(url);

const cookieArgs = (tools: Tools, url: string) =>
  tools.cookies !== null && wantsCookies(url) ? ["--cookies", tools.cookies] : [];

/** Where in a video the frames are taken: spread through it, never at its very ends. */
export function frameTimes(count: number, seconds: number | null): number[] {
  const length = Math.min(seconds ?? 60, FRAME_SECONDS);
  return Array.from(
    { length: count },
    (_, at) => Math.round(((at + 0.5) * length * 10) / count) / 10,
  );
}

/** The language a caption file is in, from its name: `subs.en-orig.vtt` is `en-orig`. */
export function languageOf(name: string): string | null {
  const match = /^subs\.(.+)\.vtt$/.exec(name);
  return match?.[1] ?? null;
}

async function sizeOf(path: string): Promise<number> {
  return (await stat(path)).size;
}

async function filesIn(dir: string): Promise<string[]> {
  try {
    return (await readdir(dir)).sort();
  } catch {
    return [];
  }
}

/** A failure of one program, as an answer. */
function failure(
  version: string,
  milliseconds: number,
  stderr: string,
  timedOut: boolean,
): Download {
  return {
    ok: false,
    ytDlp: version,
    milliseconds,
    reason: timedOut ? "timeout" : reasonFor(stderr),
    detail: timedOut ? "It took too long" : detailOf(stderr),
  };
}

/** Fetches what is wanted of one post into its own directory. Never throws: a failure is an answer. */
export async function download(
  tools: Tools,
  version: string,
  id: string,
  want: Want,
): Promise<Download> {
  const now = tools.now ?? Date.now;
  const started = now();
  /** What is left of the fetch's time. */
  const left = () => started + DEADLINE_MS - now();
  const dir = join(tools.root, id);
  await mkdir(dir, { recursive: true });
  const files: Fetched[] = [];
  const add = async (name: string, kind: FileKind, language: string | null = null) => {
    files.push({ name, kind, bytes: await sizeOf(join(dir, name)), language });
  };
  const cookies = cookieArgs(tools, want.url);

  // Captions first: when there are some, they may be all the import needs. A
  // caption that cannot be had is not a failure: the audio is fetched instead,
  // when the Worker said there is some (`audioIfNoCaptions`).
  if (want.subtitles.length > 0) {
    await tools.run(
      tools.ytDlp,
      [
        "--skip-download",
        "--write-subs",
        "--write-auto-subs",
        "--sub-langs",
        want.subtitles.join(","),
        "--sub-format",
        "vtt/best",
        "--convert-subs",
        "vtt",
        "--no-playlist",
        "--no-warnings",
        "--no-progress",
        ...cookies,
        "-o",
        join(dir, "subs.%(ext)s"),
        "--",
        want.url,
      ],
      SUBTITLES_MS,
    );
    for (const name of await filesIn(dir)) {
      if (name.endsWith(".vtt")) {
        await add(name, "subtitles", languageOf(name));
      }
    }
  }

  let cut = false;
  const captioned = files.some((file) => file.kind === "subtitles");
  if (want.audio || (want.audioIfNoCaptions && !captioned)) {
    cut = want.seconds !== null && want.seconds > AUDIO_SECONDS;
    // Fetched whole by yt-dlp itself, and cut at the hour as it is made into
    // MP3 (`-t`). Asked for a section, yt-dlp hands the download to ffmpeg,
    // and YouTube lets ffmpeg have it at about the speed it plays: on 11 Dec
    // 2026 a full-length video's audio ran out of time on every try.
    const audio = await tools.run(
      tools.ytDlp,
      [
        "--format",
        "bestaudio/best",
        "--extract-audio",
        "--audio-format",
        "mp3",
        "--audio-quality",
        "48K",
        "--postprocessor-args",
        `ExtractAudio:-ac 1 -ar 16000 -t ${AUDIO_SECONDS}`,
        "--no-playlist",
        "--no-warnings",
        "--no-progress",
        ...cookies,
        "-o",
        join(dir, "audio.%(ext)s"),
        "--",
        want.url,
      ],
      Math.max(1_000, Math.min(AUDIO_MS, left())),
    );
    if (audio.code !== 0 || !(await filesIn(dir)).includes("audio.mp3")) {
      return failure(version, now() - started, audio.stderr, audio.timedOut);
    }
    // In ten-minute pieces, without converting it again: one transcription each.
    const split = await tools.run(
      tools.ffmpeg,
      [
        "-i",
        join(dir, "audio.mp3"),
        "-f",
        "segment",
        "-segment_time",
        String(PIECE_SECONDS),
        "-c",
        "copy",
        "-y",
        join(dir, "audio-%02d.mp3"),
      ],
      AUDIO_MS,
    );
    const pieces = (await filesIn(dir)).filter((name) => /^audio-\d{2}\.mp3$/.test(name));
    if (split.code === 0 && pieces.length > 0) {
      await rm(join(dir, "audio.mp3"), { force: true });
      for (const piece of pieces) {
        await add(piece, "audio");
      }
    } else {
      // Not split: the whole of it is one piece.
      await rename(join(dir, "audio.mp3"), join(dir, "audio-00.mp3"));
      await add("audio-00.mp3", "audio");
    }
  }

  // Frames need the picture, so a small copy of the video is fetched, its
  // frames taken, and the copy deleted. Frames are an extra: without them the
  // import goes on from what it has, and they are left out when the fetch's
  // time is too short for them.
  if (want.frames > 0 && left() > want.frames * FRAME_MS) {
    const whole = want.seconds !== null && want.seconds <= WHOLE_COPY_SECONDS;
    const video = await tools.run(
      tools.ytDlp,
      [
        "--format",
        "bv*[height<=480]/b[height<=480]/wv*/w",
        ...(whole ? [] : ["--download-sections", `*0-${FRAME_SECONDS}`]),
        "--no-playlist",
        "--no-warnings",
        "--no-progress",
        ...cookies,
        "-o",
        join(dir, "video.%(ext)s"),
        "--",
        want.url,
      ],
      Math.min(VIDEO_MS, left() - want.frames * FRAME_MS),
    );
    const copy = (await filesIn(dir)).find((name) => name.startsWith("video."));
    if (video.code === 0 && copy !== undefined) {
      const times = frameTimes(want.frames, want.seconds);
      for (const [index, at] of times.entries()) {
        if (left() <= 0) {
          break;
        }
        const name = `frame-${index + 1}.jpg`;
        const frame = await tools.run(
          tools.ffmpeg,
          [
            "-ss",
            String(at),
            "-i",
            join(dir, copy),
            "-frames:v",
            "1",
            "-vf",
            "scale='min(720,iw)':-2",
            "-q:v",
            "4",
            "-y",
            join(dir, name),
          ],
          Math.min(FRAME_MS, left()),
        );
        if (frame.code === 0 && (await filesIn(dir)).includes(name)) {
          await add(name, "frame");
        }
      }
    }
    if (copy !== undefined) {
      await rm(join(dir, copy), { force: true });
    }
  }

  if (want.pictures) {
    const pictures = join(dir, "pictures");
    const gallery = await tools.run(
      tools.galleryDl,
      [
        "--range",
        `1-${MOST_PICTURES}`,
        "--directory",
        pictures,
        "--filename",
        "picture-{num}.{extension}",
        ...cookies,
        "--",
        want.url,
      ],
      PICTURES_MS,
    );
    const found = (await filesIn(pictures)).filter((name) => /\.(jpe?g|png|webp)$/i.test(name));
    if (gallery.code !== 0 && found.length === 0) {
      return failure(version, now() - started, gallery.stderr, gallery.timedOut);
    }
    for (const name of found.slice(0, MOST_PICTURES)) {
      // Kept beside the other files, so that every file is one name in one directory.
      const flat = name.toLowerCase().replace(/[^a-z0-9._-]/g, "-");
      await rm(join(dir, flat), { force: true });
      await rename(join(pictures, name), join(dir, flat));
      await add(flat, "picture");
    }
    await rm(pictures, { recursive: true, force: true });
  }

  return { ok: true, ytDlp: version, milliseconds: now() - started, id, files, cut };
}

/** Deletes a fetch's files. Called once the Worker has them, and by the sweep. */
export async function forget(root: string, id: string): Promise<void> {
  if (FETCH_ID.test(id)) {
    await rm(join(root, id), { recursive: true, force: true });
  }
}

/** How long a fetch's files are kept if the Worker never comes for them. */
export const KEEP_MS = 30 * 60_000;

/** Deletes every fetch older than `KEEP_MS`: a Worker that died part-way leaves its files. */
export async function sweep(root: string, now = Date.now()): Promise<void> {
  for (const id of await filesIn(root)) {
    try {
      if (now - (await stat(join(root, id))).mtimeMs > KEEP_MS) {
        await forget(root, id);
      }
    } catch {
      // Gone already.
    }
  }
}
