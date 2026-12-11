// The fetcher's HTTP answers. Only the Worker can reach it: a Container has no
// public address. Even so, it takes only what it needs and checks it.

import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import {
  download,
  FETCH_ID,
  FILE_NAME,
  forget,
  type Tools,
  type Want,
  wantsCookies,
} from "./download.ts";
import { probe } from "./probe.ts";
import { type Run, versionOf } from "./run.ts";

export type Deps = {
  run: Run;
  ytDlp: string;
  /** Left out, the defaults the image puts on the path. */
  ffmpeg?: string;
  galleryDl?: string;
  /** The Instagram cookies file, when the owner added one (decision 4 of the plan). */
  cookies?: string | null;
  /** Where fetches keep their files. */
  root?: string;
  /** Makes a fetch's ID. Tests give their own. */
  newId?: () => string;
};

/** The most a request body may be: a link, and room to spare. */
const BODY_LIMIT = 8 * 1024;

/** A link the fetcher will ask about: http or https, of a sensible length. */
export function linkFrom(body: unknown): string | null {
  if (body === null || typeof body !== "object" || !("url" in body)) {
    return null;
  }
  const { url } = body;
  if (typeof url !== "string" || url.length > 2000) {
    return null;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.href : null;
  } catch {
    return null;
  }
}

/** What a fetch is asked for, checked: anything else in the body is ignored. */
export function wantFrom(body: unknown): Want | null {
  const url = linkFrom(body);
  if (url === null || body === null || typeof body !== "object") {
    return null;
  }
  const asked = body as Record<string, unknown>;
  const subtitles = Array.isArray(asked.subtitles)
    ? asked.subtitles.filter(
        (lang): lang is string => typeof lang === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(lang),
      )
    : [];
  const frames = typeof asked.frames === "number" ? Math.trunc(asked.frames) : 0;
  const seconds = typeof asked.seconds === "number" && asked.seconds > 0 ? asked.seconds : null;
  return {
    url,
    subtitles: subtitles.slice(0, 5),
    audio: asked.audio === true,
    audioIfNoCaptions: asked.audioIfNoCaptions === true,
    frames: Math.max(0, Math.min(frames, 12)),
    pictures: asked.pictures === true,
    seconds,
  };
}

async function readBody(request: IncomingMessage): Promise<unknown> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    const buffer = chunk as Buffer;
    size += buffer.length;
    if (size > BODY_LIMIT) {
      return null;
    }
    chunks.push(buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    return null;
  }
}

function send(response: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(text),
  });
  response.end(text);
}

/** The request handler. yt-dlp's version is asked once and kept. */
export function createHandler(deps: Deps) {
  const tools: Tools = {
    run: deps.run,
    ytDlp: deps.ytDlp,
    ffmpeg: deps.ffmpeg ?? "ffmpeg",
    galleryDl: deps.galleryDl ?? "gallery-dl",
    cookies: deps.cookies ?? null,
    root: deps.root ?? "/tmp/fetches",
  };
  const newId = deps.newId ?? randomUUID;
  let version: Promise<string> | null = null;
  const ytDlpVersion = () => {
    version ??= versionOf(deps.run, deps.ytDlp);
    return version;
  };

  return async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const path = new URL(request.url ?? "/", "http://fetcher").pathname;
    if (request.method === "GET" && path === "/health") {
      send(response, 200, { ok: true, ytDlp: await ytDlpVersion() });
      return;
    }
    if (request.method === "POST" && path === "/probe") {
      const url = linkFrom(await readBody(request));
      if (url === null) {
        send(response, 400, { error: "Send { url } with an http or https link" });
        return;
      }
      const cookies =
        tools.cookies !== null && wantsCookies(url) ? ["--cookies", tools.cookies] : [];
      send(response, 200, await probe(deps.run, deps.ytDlp, await ytDlpVersion(), url, cookies));
      return;
    }
    if (request.method === "POST" && path === "/fetch") {
      const want = wantFrom(await readBody(request));
      if (want === null) {
        send(response, 400, { error: "Send { url, subtitles, audio, frames, pictures }" });
        return;
      }
      send(response, 200, await download(tools, await ytDlpVersion(), newId(), want));
      return;
    }
    // /files/<fetch>/<name>: one file of a fetch, sent once to the Worker.
    const file = /^\/files\/([^/]+)\/([^/]+)$/.exec(path);
    if (request.method === "GET" && file) {
      const [, id = "", name = ""] = file;
      if (!FETCH_ID.test(id) || !FILE_NAME.test(name)) {
        send(response, 404, { error: "No such file" });
        return;
      }
      const where = join(tools.root, id, name);
      let size: number;
      try {
        size = (await stat(where)).size;
      } catch {
        send(response, 404, { error: "No such file" });
        return;
      }
      response.writeHead(200, {
        "content-type": "application/octet-stream",
        "content-length": size,
      });
      createReadStream(where).pipe(response);
      return;
    }
    // /files/<fetch>: the Worker has what it needs; the files go.
    const all = /^\/files\/([^/]+)$/.exec(path);
    if (request.method === "DELETE" && all) {
      await forget(tools.root, all[1] ?? "");
      response.writeHead(204).end();
      return;
    }
    send(response, 404, { error: "Not here" });
  };
}
