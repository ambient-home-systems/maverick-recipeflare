import { env } from "cloudflare:workers";
import { FetcherCheckResponse as Answer } from "@recipeflare/schema";
import { beforeAll, describe, expect, it } from "vitest";
import { type FetcherAnswer, type FetcherTool, fetcherFor, fetcherFrom } from "../src/fetcher";
import { STARTED_IN_HEADER } from "../src/fetcher/container";
import { signedIn } from "./helpers";

const OWNER = "fetcher-owner@example.com";
const MEMBER = "fetcher-member@example.com";

// Invented: no real post's text.
const SEEN: FetcherAnswer = {
  probe: {
    ok: true,
    ytDlp: "2026.11.23",
    milliseconds: 1840,
    post: {
      site: "TikTok",
      id: "7400000000000000001",
      title: "Weeknight noodles",
      caption: "200 g noodles\n2 tbsp soy sauce",
      picture: "https://example.com/cover.jpg",
      seconds: 42,
      uploader: "a_cook",
      subtitles: [],
      autoSubtitles: ["eng-US"],
      language: "en",
      hasAudio: true,
      hasVideo: true,
      items: null,
    },
  },
  startedIn: 2300,
};

/** A fetcher that answers as it is told, and remembers what it was asked. */
function standIn(answer: FetcherAnswer): FetcherTool & { asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    async probe(url) {
      asked.push(url);
      return answer;
    },
    async download() {
      return { ok: false, ytDlp: "unknown", milliseconds: 0, reason: "unavailable", detail: "" };
    },
  };
}

/** A Durable Object namespace whose one object answers as `answer` says. */
function namespaceAnswering(answer: () => Response | Promise<Response>): DurableObjectNamespace {
  return {
    getByName: () => ({ fetch: async () => answer() }),
  } as unknown as DurableObjectNamespace;
}

describe("POST /api/v1/fetcher/check", () => {
  beforeAll(async () => {
    // The first person through the door is the owner.
    await signedIn(env, OWNER).get("/me");
    await signedIn(env, MEMBER).get("/me");
  });

  it("tells the owner what the fetcher saw of a post", async () => {
    const fetcher = standIn(SEEN);
    const api = signedIn(env, OWNER, { fetcher });

    const response = await api.post("/fetcher/check", { url: "https://www.tiktok.com/@a/video/1" });

    expect(response.status).toBe(200);
    const body = Answer.parse(await response.json());
    expect(body).toMatchObject(SEEN);
    // TikTok's oEmbed is asked too. The tests have no network, so it cannot be reached.
    expect(body.oembed).toMatchObject({ provider: "tiktok", ok: false, status: 503 });
    expect(fetcher.asked).toEqual(["https://www.tiktok.com/@a/video/1"]);
  });

  it("says when this install has no fetcher", async () => {
    const api = signedIn(env, OWNER, { fetcher: null });

    const body = Answer.parse(
      await (await api.post("/fetcher/check", { url: "https://youtu.be/abc" })).json(),
    );

    expect(body.probe).toMatchObject({ ok: false, reason: "unavailable" });
    expect(body.oembed).toMatchObject({ provider: "youtube" });
  });

  it("asks no oEmbed for a link on no platform it knows", async () => {
    const api = signedIn(env, OWNER, { fetcher: standIn(SEEN) });

    const body = Answer.parse(
      await (await api.post("/fetcher/check", { url: "https://example.com/recipe" })).json(),
    );

    expect(body.oembed).toBeNull();
  });

  it("takes only an http or https link", async () => {
    const fetcher = standIn(SEEN);
    const api = signedIn(env, OWNER, { fetcher });

    for (const url of ["file:///etc/passwd", "not a link", ""]) {
      expect((await api.post("/fetcher/check", { url })).status).toBe(400);
    }
    expect(fetcher.asked).toEqual([]);
  });

  it("is for the owner only", async () => {
    const fetcher = standIn(SEEN);
    const api = signedIn(env, MEMBER, { fetcher });

    const response = await api.post("/fetcher/check", { url: "https://youtu.be/abc" });

    expect(response.status).toBe(403);
    expect(fetcher.asked).toEqual([]);
  });

  it("finds no Container in the tests, and says so", async () => {
    // The binding is there, as in production; the Container is not, as in `pnpm dev`.
    const api = signedIn(env, OWNER);

    const body = Answer.parse(
      await (await api.post("/fetcher/check", { url: "https://youtu.be/abc" })).json(),
    );

    expect(body).toMatchObject({ probe: { ok: false, reason: "unavailable" }, startedIn: null });
  });
});

describe("fetcherFrom", () => {
  it("reads the fetcher's answer, and how long it took to start", async () => {
    const tool = fetcherFrom(
      namespaceAnswering(() =>
        Response.json(SEEN.probe, { headers: { [STARTED_IN_HEADER]: "2300" } }),
      ),
    );

    expect(await tool.probe("https://www.tiktok.com/@a/video/1")).toEqual(SEEN);
  });

  it("says nothing of a start when the Container was already up", async () => {
    const tool = fetcherFrom(namespaceAnswering(() => Response.json(SEEN.probe)));

    expect((await tool.probe("https://youtu.be/abc")).startedIn).toBeNull();
  });

  it.each([
    ["one that is not there", () => Response.json({ error: {} }, { status: 503 })],
    ["an answer that does not fit", () => Response.json({ ok: true, post: "nonsense" })],
    ["an answer that is not JSON", () => new Response("<html>", { status: 502 })],
    [
      "one that cannot be reached",
      () => {
        throw new Error("gone");
      },
    ],
  ])("treats %s as unavailable", async (_what, answer) => {
    const tool = fetcherFrom(namespaceAnswering(answer));

    expect((await tool.probe("https://youtu.be/abc")).probe).toMatchObject({
      ok: false,
      reason: "unavailable",
    });
  });
});

describe("fetcherFor", () => {
  it("is null on an install with no fetcher", () => {
    expect(fetcherFor({})).toBeNull();
    expect(fetcherFor(env)).not.toBeNull();
  });
});

describe("fetcherFrom's download", () => {
  const WANT = {
    subtitles: ["en"],
    audio: false,
    audioIfNoCaptions: true,
    frames: 1,
    pictures: false,
    seconds: 60,
  };
  const FETCHED = {
    ok: true,
    ytDlp: "2026.11.23",
    milliseconds: 4200,
    id: "fetch-0001",
    files: [
      { name: "subs.en.vtt", kind: "subtitles", bytes: 6, language: "en" },
      { name: "frame-1.jpg", kind: "frame", bytes: 4, language: null },
    ],
    cut: false,
  };

  /** The fetcher's program, standing in: a fetch, its files, and letting them go. */
  function program(
    files: Record<string, string | null> = { "subs.en.vtt": "WEBVTT", "frame-1.jpg": "jpeg" },
  ) {
    const asked: string[] = [];
    const namespace = {
      getByName: () => ({
        fetch: async (input: string, init?: RequestInit) => {
          const path = new URL(input).pathname;
          asked.push(`${init?.method ?? "GET"} ${path}`);
          if (path === "/fetch") {
            return Response.json(FETCHED);
          }
          const name = path.split("/").at(-1) ?? "";
          if (init?.method === "DELETE") {
            return new Response(null, { status: 204 });
          }
          const body = files[name];
          return body === null || body === undefined
            ? new Response("gone", { status: 404 })
            : new Response(body);
        },
      }),
    } as unknown as DurableObjectNamespace;
    return { namespace, asked };
  }

  it("hands each file over as it arrives, then lets the fetcher forget them", async () => {
    const { namespace, asked } = program();
    const kept: [string, string][] = [];

    const answer = await fetcherFrom(namespace).download(
      "https://youtu.be/abc",
      WANT,
      async (file, body) => {
        kept.push([file.name, new TextDecoder().decode(body)]);
      },
    );

    expect(answer).toMatchObject({ ok: true, id: "fetch-0001" });
    expect(kept).toEqual([
      ["subs.en.vtt", "WEBVTT"],
      ["frame-1.jpg", "jpeg"],
    ]);
    expect(asked).toEqual([
      "POST /fetch",
      "GET /files/fetch-0001/subs.en.vtt",
      "GET /files/fetch-0001/frame-1.jpg",
      "DELETE /files/fetch-0001",
    ]);
  });

  it("fails as a whole when a file cannot be had, and still lets the fetcher forget them", async () => {
    const { namespace, asked } = program({ "subs.en.vtt": "WEBVTT", "frame-1.jpg": null });

    const answer = await fetcherFrom(namespace).download(
      "https://youtu.be/abc",
      WANT,
      async () => {},
    );

    expect(answer).toMatchObject({ ok: false, reason: "failed" });
    expect(asked.at(-1)).toBe("DELETE /files/fetch-0001");
  });

  it("is unavailable where there is no Container, as in the tests", async () => {
    const tool = fetcherFor(env);
    const answer = await tool?.download("https://youtu.be/abc", WANT, async () => {});
    expect(answer).toMatchObject({ ok: false, reason: "unavailable" });
  });
});
