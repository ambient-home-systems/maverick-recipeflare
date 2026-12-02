// Starts the fetcher. The Container's start script runs this once yt-dlp is
// up to date.

import { createServer } from "node:http";
import { createHandler } from "./app.ts";
import { runProgram } from "./run.ts";

const port = Number(process.env.PORT ?? "8080");
const handler = createHandler({ run: runProgram, ytDlp: process.env.YTDLP ?? "yt-dlp" });

createServer((request, response) => {
  handler(request, response).catch((error: unknown) => {
    console.error("fetcher: a request failed", error);
    if (!response.headersSent) {
      response.writeHead(500, { "content-type": "application/json" });
    }
    response.end('{"error":"The fetcher failed"}');
  });
}).listen(port, () => {
  console.log(`fetcher: listening on ${port}`);
});
