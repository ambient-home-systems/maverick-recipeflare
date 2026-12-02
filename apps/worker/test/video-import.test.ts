import { env } from "cloudflare:workers";
import { ImportDetail, ImportJob, type RecipeDraft } from "@recipeflare/schema";
import { fixtureMember } from "@recipeflare/schema/fixtures";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createImportJob, loadImportJob } from "../src/db/importJobs";
import { IMPORT_HANDLERS } from "../src/imports/handlers";
import { runImportJob } from "../src/imports/runner";
import { followShortLink } from "../src/imports/video";
import { plainPage } from "./fixtures/recipe-pages";
import { noAi, seedLists, signedIn } from "./helpers";

const db = env.DB;
// Invented IDs, shaped as each platform writes them.
const YT = "dQw4w9WgXcB";
const TT = "7400000000000000002";

/** A queue that keeps what it is sent, so a test can import without the runner. */
function keptQueue() {
  const sent: unknown[] = [];
  const queue = {
    send: vi.fn(async (message: unknown) => {
      sent.push(message);
    }),
  } as unknown as Queue;
  return { queue, sent };
}

/** A network that answers each address as `pages` says, and nothing else. */
function network(pages: Record<string, () => Response>) {
  const asked: string[] = [];
  const fetcher = (async (input: RequestInfo | URL) => {
    asked.push(String(input));
    const answer = pages[String(input)];
    if (!answer) {
      throw new Error(`nothing is served at ${String(input)}`);
    }
    return answer();
  }) as typeof fetch;
  return { fetcher, asked };
}

const redirect = (to: string) => new Response(null, { status: 301, headers: { Location: to } });

beforeAll(async () => {
  await seedLists(db);
});

describe("POST /api/v1/imports with a video", () => {
  const { queue } = keptQueue();
  const api = signedIn({ ...env, IMPORT_QUEUE: queue }, fixtureMember.email ?? "");

  it("makes a video import, on its platform, kept by the video's own address", async () => {
    const response = await api.post("/imports", {
      kind: "url",
      url: `https://www.youtube.com/shorts/${YT}?feature=share`,
    });

    expect(response.status).toBe(202);
    const job = ImportJob.parse(await response.json());
    expect(job).toMatchObject({
      kind: "video",
      platform: "youtube",
      status: "queued",
      sourceUrl: `https://www.youtube.com/watch?v=${YT}`,
    });
  });

  it("keeps a short link as it was given when it cannot be followed", async () => {
    // The tests have no network: the short link cannot be followed, and is not refused for it.
    const response = await api.post("/imports", {
      kind: "url",
      url: "https://vm.tiktok.com/ZMabc123/",
    });

    expect(response.status).toBe(202);
    expect(ImportJob.parse(await response.json())).toMatchObject({
      kind: "video",
      platform: "tiktok",
      sourceUrl: "https://vm.tiktok.com/ZMabc123/",
    });
  });

  it("imports a recipe page as a page, as before", async () => {
    const response = await api.post("/imports", {
      kind: "url",
      url: "https://kitchen.example.com/recipes/noodles",
    });

    const job = ImportJob.parse(await response.json());
    expect(job.kind).toBe("url");
    expect(job.platform).toBeUndefined();
  });

  it("reads a video's page sent by the cook's browser as that page", async () => {
    const response = await api.post("/imports", {
      kind: "url",
      url: `https://www.tiktok.com/@a_cook/video/${TT}`,
      page: { siteName: "TikTok", blocks: [], text: "Noodles\n200 g noodles\nBoil them." },
    });

    expect(ImportJob.parse(await response.json())).toMatchObject({ kind: "url" });
  });

  it("says when the household already has a recipe from the same video, however it was linked", async () => {
    const saved = await api.post("/recipes", {
      title: "Family Chili From The Video",
      sourceUrl: `https://youtu.be/${YT}?si=shared`,
    });
    expect(saved.status).toBe(201);

    const response = await api.post("/imports", {
      kind: "url",
      url: `https://m.youtube.com/watch?v=${YT}&t=42s`,
    });
    const job = ImportJob.parse(await response.json());
    const detail = ImportDetail.parse(await (await api.get(`/imports/${job.id}`)).json());

    expect(detail.duplicate).toEqual({
      slug: "family-chili-from-the-video",
      title: "Family Chili From The Video",
    });
  });
});

describe("followShortLink", () => {
  it("follows a short link's redirects to the address that names the video", async () => {
    const long = `https://www.tiktok.com/@a_cook/video/${TT}?_r=1&is_from_webapp=1`;
    const { fetcher, asked } = network({
      "https://vm.tiktok.com/ZMabc123/": () => redirect("https://www.tiktok.com/t/ZTabc999/"),
      "https://www.tiktok.com/t/ZTabc999/": () => redirect(long),
    });

    expect(await followShortLink("https://vm.tiktok.com/ZMabc123/", fetcher)).toBe(long);
    // It stops at the video's address: the video's own page is not asked for.
    expect(asked).toHaveLength(2);
  });

  it("keeps the link as given when it leads to a sign-in page", async () => {
    const { fetcher } = network({
      "https://www.instagram.com/share/reel/BAabc123": () =>
        redirect("https://www.instagram.com/accounts/login/"),
    });

    expect(await followShortLink("https://www.instagram.com/share/reel/BAabc123", fetcher)).toBe(
      "https://www.instagram.com/share/reel/BAabc123",
    );
  });

  it("keeps the link as given when it is not a redirect, or cannot be reached", async () => {
    const { fetcher } = network({ "https://fb.watch/abcDEF123/": () => new Response("<html>") });

    expect(await followShortLink("https://fb.watch/abcDEF123/", fetcher)).toBe(
      "https://fb.watch/abcDEF123/",
    );
    expect(await followShortLink("https://vt.tiktok.com/ZSabc123/", fetcher)).toBe(
      "https://vt.tiktok.com/ZSabc123/",
    );
  });

  it("does not follow a redirect to an address a link import would refuse", async () => {
    const { fetcher, asked } = network({
      "https://vm.tiktok.com/ZMabc123/": () => redirect("http://127.0.0.1/video/1"),
    });

    expect(await followShortLink("https://vm.tiktok.com/ZMabc123/", fetcher)).toBe(
      "https://vm.tiktok.com/ZMabc123/",
    );
    expect(asked).toEqual(["https://vm.tiktok.com/ZMabc123/"]);
  });
});

describe("a video import, until it has stages of its own", () => {
  it("is read as a link import reads a page", async () => {
    const url = `https://www.tiktok.com/@a_cook/video/${TT}`;
    const created = await createImportJob(
      db,
      { kind: "video", sourceUrl: url, input: { url, platform: "tiktok" } },
      fixtureMember.id,
    );
    const { fetcher } = network({
      [url]: () => new Response(plainPage, { headers: { "Content-Type": "text/html" } }),
    });

    expect(
      await runImportJob(created.id, IMPORT_HANDLERS, { fetch: fetcher, env, ai: noAi }),
    ).toEqual({ ack: true });

    const job = await loadImportJob(db, created.id);
    expect(job).toMatchObject({ kind: "video", platform: "tiktok", status: "needs_review" });
    expect((job?.result?.draft as RecipeDraft | undefined)?.title).toBe("Skillet Corn Cakes");
  });
});
