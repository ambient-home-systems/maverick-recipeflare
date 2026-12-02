import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { createHandler, linkFrom } from "../src/app.ts";
import type { Run } from "../src/run.ts";

let server: Server | null = null;

afterEach(() => {
  server?.close();
  server = null;
});

/** Serves the fetcher on a free port, with a yt-dlp that answers as `run` says. */
async function serve(run: Run): Promise<string> {
  const handler = createHandler({ run, ytDlp: "yt-dlp" });
  const listening = createServer((request, response) => void handler(request, response));
  server = listening;
  await new Promise<void>((resolve) => listening.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(listening.address() as AddressInfo).port}`;
}

const ytDlp: Run = async (_program, args) =>
  args[0] === "--version"
    ? { code: 0, stdout: "2026.11.23\n", stderr: "", timedOut: false }
    : { code: 0, stdout: '{"extractor_key":"Youtube","id":"abc"}', stderr: "", timedOut: false };

describe("the fetcher's answers", () => {
  it("says it is ready, and which yt-dlp it runs", async () => {
    const base = await serve(ytDlp);
    const response = await fetch(`${base}/health`);
    expect(await response.json()).toEqual({ ok: true, ytDlp: "2026.11.23" });
  });

  it("probes a link", async () => {
    const base = await serve(ytDlp);
    const response = await fetch(`${base}/probe`, {
      method: "POST",
      body: JSON.stringify({ url: "https://youtu.be/abc" }),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, post: { site: "Youtube", id: "abc" } });
  });

  it("refuses anything but an http or https link", async () => {
    const base = await serve(ytDlp);
    for (const body of ['{"url":"file:///etc/passwd"}', '{"url":"--exec=rm"}', "nonsense", "{}"]) {
      const response = await fetch(`${base}/probe`, { method: "POST", body });
      expect(response.status).toBe(400);
    }
  });

  it("refuses a body that is far too large", async () => {
    const base = await serve(ytDlp);
    const response = await fetch(`${base}/probe`, {
      method: "POST",
      body: JSON.stringify({ url: `https://youtu.be/${"a".repeat(10_000)}` }),
    });
    expect(response.status).toBe(400);
  });

  it("knows nothing else", async () => {
    const base = await serve(ytDlp);
    expect((await fetch(`${base}/`)).status).toBe(404);
  });
});

describe("linkFrom", () => {
  it("takes an http or https link of a sensible length", () => {
    expect(linkFrom({ url: "https://www.tiktok.com/@a/video/1" })).toBe(
      "https://www.tiktok.com/@a/video/1",
    );
    expect(linkFrom({ url: `https://a.example/${"x".repeat(2000)}` })).toBeNull();
    expect(linkFrom({ url: 7 })).toBeNull();
    expect(linkFrom(null)).toBeNull();
  });
});
