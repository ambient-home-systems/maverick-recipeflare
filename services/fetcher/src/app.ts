// The fetcher's HTTP answers. Only the Worker can reach it: a Container has no
// public address. Even so, it takes only what it needs and checks it.

import type { IncomingMessage, ServerResponse } from "node:http";
import { probe } from "./probe.ts";
import { type Run, versionOf } from "./run.ts";

export type Deps = { run: Run; ytDlp: string };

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
      send(response, 200, await probe(deps.run, deps.ytDlp, await ytDlpVersion(), url));
      return;
    }
    send(response, 404, { error: "Not here" });
  };
}
