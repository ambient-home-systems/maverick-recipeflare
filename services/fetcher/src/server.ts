// Starts the fetcher. The Container's start script runs this once yt-dlp is
// up to date.

import { mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createHandler } from "./app.ts";
import { FETCH_ROOT, sweep } from "./download.ts";
import { runProgram } from "./run.ts";

const port = Number(process.env.PORT ?? "8080");

// The Instagram cookies, when the owner added them, arrive as the Worker
// starts the Container. They are written to a file only this user can read.
let cookies: string | null = null;
const given = process.env.INSTAGRAM_COOKIES?.trim();
if (given) {
  cookies = "/tmp/instagram-cookies.txt";
  writeFileSync(cookies, `${given}\n`, { mode: 0o600 });
}

mkdirSync(FETCH_ROOT, { recursive: true });
// A Worker that died part-way leaves a fetch's files behind; they go after a while.
setInterval(() => void sweep(FETCH_ROOT), 5 * 60_000).unref();

const handler = createHandler({
  run: runProgram,
  ytDlp: process.env.YTDLP ?? "yt-dlp",
  cookies,
  root: FETCH_ROOT,
});

createServer((request, response) => {
  handler(request, response).catch((error: unknown) => {
    console.error("fetcher: a request failed", error);
    if (!response.headersSent) {
      response.writeHead(500, { "content-type": "application/json" });
    }
    response.end('{"error":"The fetcher failed"}');
  });
}).listen(port, () => {
  console.log(`fetcher: listening on ${port}${cookies ? ", with Instagram cookies" : ""}`);
});
