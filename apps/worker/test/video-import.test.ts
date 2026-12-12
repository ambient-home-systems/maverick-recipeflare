import { env } from "cloudflare:workers";
import {
  type FetcherDownload,
  type FetcherReason,
  type FetcherWant,
  ImportDetail,
  ImportJob,
  LinkCheck,
  postHasRecipe,
  videoSourceParts,
} from "@recipeflare/schema";
import { fixtureMember } from "@recipeflare/schema/fixtures";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { BUILD_PROMPT, METHOD_PROMPT, VIDEO_BUILD_PROMPT } from "../src/ai/prompts";
import { createAiRunner } from "../src/ai/runner";
import { createImportJob, loadImportJob, loadImportJobForRun } from "../src/db/importJobs";
import type { FetcherAnswer, FetcherTool } from "../src/fetcher";
import type { Reading } from "../src/imports/build";
import { IMPORT_HANDLERS } from "../src/imports/handlers";
import { type ImportTools, runImportJob } from "../src/imports/runner";
import { CUT_DOUBT, followShortLink } from "../src/imports/video";
import { chatAnswer, seedLists, signedIn, standInBinding } from "./helpers";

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

describe("GET /api/v1/imports/link", () => {
  const { queue } = keptQueue();
  const api = signedIn({ ...env, IMPORT_QUEUE: queue }, fixtureMember.email ?? "");
  const check = async (url: string) => {
    const response = await api.get(`/imports/link?url=${encodeURIComponent(url)}`);
    expect(response.status).toBe(200);
    return LinkCheck.parse(await response.json());
  };
  const VIDEO = "dQw4w9WgXcC";

  it("knows nothing of a link the household has not met", async () => {
    expect(await check(`https://www.youtube.com/watch?v=${VIDEO}`)).toEqual({
      url: `https://www.youtube.com/watch?v=${VIDEO}`,
      recipe: null,
      waiting: null,
    });
  });

  it("says a video is in the list, and then a recipe, however it was linked", async () => {
    const started = await api.post("/imports", {
      kind: "url",
      url: `https://youtu.be/${VIDEO}?si=shared`,
    });
    const job = ImportJob.parse(await started.json());

    expect((await check(`https://www.youtube.com/shorts/${VIDEO}`)).waiting).toEqual({
      id: job.id,
      status: "queued",
    });

    // Removed from the list, and saved by hand from another form of its link.
    expect((await api.delete(`/imports/${job.id}`)).status).toBe(204);
    const saved = await api.post("/recipes", {
      title: "Chili From The Shared Video",
      sourceUrl: `https://m.youtube.com/watch?v=${VIDEO}`,
    });
    expect(saved.status).toBe(201);
    expect(await check(`https://youtube.com/watch?v=${VIDEO}&t=10s`)).toMatchObject({
      recipe: { slug: "chili-from-the-shared-video", title: "Chili From The Shared Video" },
      waiting: null,
    });
  });

  it("knows a recipe page by its own address", async () => {
    await api.post("/recipes", {
      title: "Traybake From A Page",
      sourceUrl: "https://kitchen.example.com/traybake",
    });
    expect((await check("https://kitchen.example.com/traybake")).recipe).toMatchObject({
      title: "Traybake From A Page",
    });
  });

  it("keeps a short link as it is when it cannot be followed, and imports nothing", async () => {
    const before = (await (await api.get("/imports")).json()) as { items: unknown[] };
    expect((await check("https://vm.tiktok.com/ZMabc999/")).url).toBe(
      "https://vm.tiktok.com/ZMabc999/",
    );
    const after = (await (await api.get("/imports")).json()) as { items: unknown[] };
    expect(after.items).toHaveLength(before.items.length);
    expect(queue.send).not.toHaveBeenCalledWith(expect.anything(), undefined);
  });

  it("takes only an http or https link", async () => {
    for (const url of ["file:///etc/passwd", "not a link", ""]) {
      const response = await api.get(`/imports/link?url=${encodeURIComponent(url)}`);
      expect(response.status).toBe(400);
    }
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

// Invented post texts, shaped as the ones the owner's checks met.
const POST_WITH_RECIPE = `Garlic Bread for soup night
Ingredients:
- 1 loaf crusty bread
- 4 tbsp butter, soft
- 2 cloves garlic, crushed
Method:
1. Mix the butter and garlic. Spread on the bread.
2. Bake at 400 until crisp.
More at kitchen.example.com #easyrecipe`;
const POST_ELSEWHERE =
  "Just another easy dinner you can make at home Recipe on AtHolmescooking.com #dinner #easyrecipes";

/** A faithful reading of POST_WITH_RECIPE, as the build stage asks a model for. */
const READING: Reading = {
  recipe: true,
  title: "Garlic Bread for soup night",
  description: "",
  yield: null,
  prepTime: null,
  cookTime: null,
  totalTime: null,
  source: null,
  ingredients: [
    { section: null, line: "1 loaf crusty bread", doubt: null },
    { section: null, line: "4 tbsp butter, soft", doubt: null },
    { section: null, line: "2 cloves garlic, crushed", doubt: null },
  ],
  steps: [
    { section: null, text: "Mix the butter and garlic. Spread on the bread.", doubt: null },
    { section: null, text: "Bake at 400 until crisp.", doubt: null },
  ],
  notes: [],
};

/** What the fetcher says of a post, as `/probe` answers. */
function seen(caption: string | null): FetcherAnswer {
  return {
    probe: {
      ok: true,
      ytDlp: "2026.11.23",
      milliseconds: 2400,
      post: {
        site: "TikTok",
        id: TT,
        title: "Garlic bread for soup night",
        caption,
        picture: "https://cdn.example.com/cover.jpg",
        seconds: 68,
        uploader: "a_cook",
        subtitles: [],
        autoSubtitles: [],
        language: null,
        hasAudio: true,
        hasVideo: true,
        items: null,
      },
    },
    startedIn: null,
  };
}

/** A fetcher that answers every probe as `answer` says, and counts them. */
/** Files the fetcher hands over by default: captions and a frame. */
const FILES: Record<string, string> = {
  "subs.en-orig.vtt": "WEBVTT\n\nTwo eggs",
  "frame-1.jpg": "jpeg",
};

const fetchedFiles = (files: Record<string, string>): FetcherDownload => ({
  ok: true,
  ytDlp: "2026.11.23",
  milliseconds: 4200,
  id: "fetch-0001",
  files: Object.entries(files).map(([name, body]) => ({
    name,
    kind: name.endsWith(".vtt") ? "subtitles" : name.endsWith(".mp3") ? "audio" : "frame",
    bytes: body.length,
    language: name.endsWith(".vtt") ? "en-orig" : null,
  })),
  cut: false,
});

/**
 * A fetcher that answers every probe as `answer` says and every download as
 * `fetched` says, handing over `files`, and remembers what it was asked.
 */
function fetcherSaying(
  answer: FetcherAnswer,
  fetched: FetcherDownload = fetchedFiles(FILES),
  files: Record<string, string> = FILES,
): FetcherTool & { asked: string[]; wanted: FetcherWant[] } {
  const asked: string[] = [];
  const wanted: FetcherWant[] = [];
  return {
    asked,
    wanted,
    async probe(url) {
      asked.push(url);
      return answer;
    },
    async download(url, want, keep) {
      asked.push(`download ${url}`);
      wanted.push(want);
      if (fetched.ok) {
        for (const file of fetched.files) {
          await keep(file, new TextEncoder().encode(files[file.name] ?? "").buffer as ArrayBuffer);
        }
      }
      return fetched;
    },
  };
}

/** The names of what an import keeps in R2. */
async function mediaOf(jobId: string): Promise<string[]> {
  const listed = await env.MEDIA.list({ prefix: `import-media/${jobId}/` });
  return listed.objects.map((object) => object.key.split("/").at(-1) ?? "").sort();
}

const refused = (reason: FetcherReason): FetcherAnswer => ({
  probe: { ok: false, ytDlp: "2026.11.23", milliseconds: 900, reason, detail: "said no" },
  startedIn: null,
});

describe("a video import", () => {
  const url = `https://www.tiktok.com/@a_cook/video/${TT}`;
  const queued = () =>
    createImportJob(
      db,
      { kind: "video", sourceUrl: url, input: { url, platform: "tiktok" } },
      fixtureMember.id,
    );
  const job = async (id: string) => ImportJob.parse(await loadImportJob(db, id));
  const toolsWith = (fetcher: FetcherTool | null, answers: unknown[] = []) => {
    const binding = standInBinding(answers);
    const tools: ImportTools = {
      fetch: (async () => {
        throw new Error("no network here");
      }) as unknown as typeof fetch,
      env,
      ai: createAiRunner(binding, {}),
      fetcher,
      send: async () => {},
    };
    return { binding, tools };
  };

  it("writes up a post whose text holds the recipe, with nothing downloaded", async () => {
    const created = await queued();
    const fetcher = fetcherSaying(seen(POST_WITH_RECIPE));
    const { tools, binding } = toolsWith(fetcher, [chatAnswer(READING)]);

    expect(await runImportJob(created.id, IMPORT_HANDLERS, tools, null)).toEqual({ ack: true });
    expect(await job(created.id)).toMatchObject({ status: "running", stage: "build" });
    expect(binding.calls).toHaveLength(0);
    await runImportJob(created.id, IMPORT_HANDLERS, tools, "build");

    const after = await job(created.id);
    expect(after).toMatchObject({ status: "needs_review", kind: "video" });
    expect(after.result).toMatchObject({
      readBy: "ai",
      sourceText: POST_WITH_RECIPE,
      namedSites: ["https://kitchen.example.com"],
      note: null,
      issues: [],
    });
    expect(after.result?.draft).toMatchObject({
      title: "Garlic Bread for soup night",
      sourceUrl: url,
      sourceName: "a_cook",
      imageUrl: "https://cdn.example.com/cover.jpg",
    });
    // The fetcher was asked for the post's metadata, once.
    expect(fetcher.asked).toEqual([url]);
    // A post's written recipe is copied as written, as pasted text is.
    const calls = (await loadImportJobForRun(db, created.id))?.work.calls ?? [];
    expect(calls.find((call) => call.task === "build")?.prompt).toBe(BUILD_PROMPT.version);
    // And no method is written for it: its steps are as the post gives them.
    expect(calls.map((call) => call.prompt)).not.toContain(METHOD_PROMPT.version);
  });

  it("fetches what the video has when the post text holds no recipe, and keeps it in R2", async () => {
    const created = await queued();
    const fetcher = fetcherSaying(seen(POST_ELSEWHERE));
    const { tools } = toolsWith(fetcher);

    await runImportJob(created.id, IMPORT_HANDLERS, tools, null);
    expect(await job(created.id)).toMatchObject({ status: "running", stage: "download" });
    expect(await runImportJob(created.id, IMPORT_HANDLERS, tools, "download")).toEqual({
      ack: true,
    });

    // No captions on this video: its audio is listened to instead, with six frames for the screen.
    expect(fetcher.wanted).toEqual([
      {
        subtitles: [],
        audio: true,
        audioIfNoCaptions: false,
        frames: 6,
        pictures: false,
        seconds: 68,
      },
    ]);
    expect(await mediaOf(created.id)).toEqual(["frame-1.jpg", "subs.en-orig.vtt"]);
    const kept = await env.MEDIA.get(`import-media/${created.id}/subs.en-orig.vtt`);
    expect(await kept?.text()).toBe("WEBVTT\n\nTwo eggs");
    // With captions and no audio, the words on screen are read next.
    expect(await job(created.id)).toMatchObject({ status: "running", stage: "frames" });
  });

  it("asks for the captions in the video's own language, and then not for its audio", async () => {
    const created = await queued();
    const captioned = seen(POST_ELSEWHERE);
    if (captioned.probe.ok) {
      captioned.probe.post.autoSubtitles = ["de", "en", "fr"];
      captioned.probe.post.language = "en";
    }
    const fetcher = fetcherSaying(captioned);
    const { tools } = toolsWith(fetcher);

    await runImportJob(created.id, IMPORT_HANDLERS, tools, null);
    await runImportJob(created.id, IMPORT_HANDLERS, tools, "download");

    // Its audio only if the captions cannot be had: YouTube lists captions it does not always hand over.
    expect(fetcher.wanted[0]).toMatchObject({
      subtitles: ["en"],
      audio: false,
      audioIfNoCaptions: true,
      frames: 6,
    });
  });

  it("fetches a picture post's pictures", async () => {
    const created = await queued();
    const fetcher = fetcherSaying(refused("no_video"), fetchedFiles({}));
    const { tools } = toolsWith(fetcher);

    await runImportJob(created.id, IMPORT_HANDLERS, tools, null);
    await runImportJob(created.id, IMPORT_HANDLERS, tools, "download");

    expect(fetcher.wanted).toEqual([
      {
        subtitles: [],
        audio: false,
        audioIfNoCaptions: false,
        frames: 0,
        pictures: true,
        seconds: null,
      },
    ]);
  });

  it("keeps a bookmark with the post's text when the site refuses the download, and does not try again", async () => {
    const created = await queued();
    const fetcher = fetcherSaying(seen(POST_ELSEWHERE), {
      ok: false,
      ytDlp: "2026.11.23",
      milliseconds: 800,
      reason: "refused",
      detail: "HTTP Error 403",
    });
    const { tools } = toolsWith(fetcher);

    await runImportJob(created.id, IMPORT_HANDLERS, tools, null);
    expect(await runImportJob(created.id, IMPORT_HANDLERS, tools, "download")).toEqual({
      ack: true,
    });

    const after = await job(created.id);
    expect(after.result).toMatchObject({ readBy: "link", sourceText: POST_ELSEWHERE });
    expect(after.result?.note).toMatch(/turned the app away/);
    expect(fetcher.asked.filter((asked) => asked.startsWith("download"))).toHaveLength(1);
  });

  it("tries a failed download again, and replaces the first run's files", async () => {
    const created = await queued();
    let tries = 0;
    const good = fetcherSaying(seen(POST_ELSEWHERE));
    const flaky: FetcherTool = {
      probe: good.probe,
      async download(url, want, keep) {
        tries += 1;
        if (tries === 1) {
          await keep(
            { name: "frame-1.jpg", kind: "frame", bytes: 5, language: null },
            new TextEncoder().encode("first").buffer as ArrayBuffer,
          );
          return { ok: false, ytDlp: "v", milliseconds: 0, reason: "failed", detail: "cut off" };
        }
        return good.download(url, want, keep);
      },
    };
    const { tools } = toolsWith(flaky);

    await runImportJob(created.id, IMPORT_HANDLERS, tools, null);
    expect(await runImportJob(created.id, IMPORT_HANDLERS, tools, "download")).toMatchObject({
      ack: false,
    });
    await runImportJob(created.id, IMPORT_HANDLERS, tools, "download");

    expect(tries).toBe(2);
    const frame = await env.MEDIA.get(`import-media/${created.id}/frame-1.jpg`);
    expect(await frame?.text()).toBe("jpeg");
  });

  it("deletes what an import fetched when the import is removed", async () => {
    const created = await queued();
    const { tools } = toolsWith(fetcherSaying(seen(POST_ELSEWHERE)));
    await runImportJob(created.id, IMPORT_HANDLERS, tools, null);
    await runImportJob(created.id, IMPORT_HANDLERS, tools, "download");
    expect(await mediaOf(created.id)).toHaveLength(2);
    const api = signedIn(env, fixtureMember.email ?? "");

    expect((await api.delete(`/imports/${created.id}`)).status).toBe(204);
    await api.settled();

    expect(await mediaOf(created.id)).toEqual([]);
  });

  it("keeps a video nothing could be read from as a bookmark, and offers the site its post names", async () => {
    const created = await queued();
    // The video gives nothing more; the model finds no recipe in the post text alone.
    const { tools, binding } = toolsWith(fetcherSaying(seen(POST_ELSEWHERE), fetchedFiles({})), [
      chatAnswer({ ...READING, recipe: false, ingredients: [], steps: [] }),
    ]);

    expect(await runImportJob(created.id, IMPORT_HANDLERS, tools, null)).toEqual({ ack: true });
    await runImportJob(created.id, IMPORT_HANDLERS, tools, "download");
    await runImportJob(created.id, IMPORT_HANDLERS, tools, "build");

    const after = await job(created.id);
    expect(after.status).toBe("needs_review");
    expect(after.result).toMatchObject({
      readBy: "link",
      sourceText: POST_ELSEWHERE,
      namedSites: ["https://atholmescooking.com"],
      issues: [],
    });
    // It says the video gave nothing, not only that the post's text holds no recipe.
    expect(after.result?.note).toMatch(
      /^Nothing could be fetched from the video itself.*no recipe could be read from the post's text.*kept as a link\.$/s,
    );
    expect(after.result?.draft).toMatchObject({
      title: "Garlic bread for soup night",
      sourceUrl: url,
      imageUrl: "https://cdn.example.com/cover.jpg",
    });
    expect(after.result?.draft.ingredientSections).toEqual([]);
    // One model was asked, to write up the post text, and found nothing.
    expect(binding.calls).toHaveLength(1);
  });

  it("keeps what was heard and seen beside a bookmark whose video holds no recipe, and says so", async () => {
    const created = await queued();
    const said = { "subs.en-orig.vtt": "WEBVTT\n\nSo crispy. Look at that crunch." };
    const { tools } = toolsWith(fetcherSaying(seen(POST_ELSEWHERE), fetchedFiles(said), said), [
      chatAnswer({ ...READING, recipe: false, ingredients: [], steps: [] }),
    ]);

    await runImportJob(created.id, IMPORT_HANDLERS, tools, null);
    await runImportJob(created.id, IMPORT_HANDLERS, tools, "download");
    await runImportJob(created.id, IMPORT_HANDLERS, tools, "build");

    const after = await job(created.id);
    expect(after.result?.readBy).toBe("link");
    expect(after.result?.note).toBe(
      "No recipe could be read from what was said and seen in the video, which is beside it. It is kept as a link.",
    );
    // Review shows each part as it shows a draft's.
    expect(videoSourceParts(after.result?.sourceText ?? "")).toEqual([
      { part: "post", label: "Post text", text: POST_ELSEWHERE },
      { part: "captions", label: "Captions on the video", text: "So crispy. Look at that crunch." },
    ]);
    expect(after.result?.namedSites).toEqual(["https://atholmescooking.com"]);
  });

  it("says when a fetched video gave no words at all, and keeps only the post's text", async () => {
    const created = await queued();
    const silent = { "subs.en-orig.vtt": "WEBVTT\n\n" };
    const { tools, binding } = toolsWith(
      fetcherSaying(seen(POST_ELSEWHERE), fetchedFiles(silent), silent),
      [chatAnswer({ ...READING, recipe: false, ingredients: [], steps: [] })],
    );

    await runImportJob(created.id, IMPORT_HANDLERS, tools, null);
    await runImportJob(created.id, IMPORT_HANDLERS, tools, "download");
    await runImportJob(created.id, IMPORT_HANDLERS, tools, "build");

    const after = await job(created.id);
    expect(after.result).toMatchObject({ readBy: "link", sourceText: POST_ELSEWHERE });
    expect(after.result?.note).toMatch(/^Nothing was said in the video, and no words were seen/);
    // The post's text was written up, and held no recipe.
    expect(binding.calls).toHaveLength(1);

    // With no post text either, there is nothing to ask a model about.
    const bare = await queued();
    const none = toolsWith(fetcherSaying(seen(null), fetchedFiles(silent), silent));
    await runImportJob(bare.id, IMPORT_HANDLERS, none.tools, null);
    await runImportJob(bare.id, IMPORT_HANDLERS, none.tools, "download");
    await runImportJob(bare.id, IMPORT_HANDLERS, none.tools, "build");
    const empty = await job(bare.id);
    expect(empty.result).toMatchObject({ readBy: "link", sourceText: null });
    expect(empty.result?.note).toMatch(/^Nothing was said in the video/);
    expect(none.binding.calls).toHaveLength(0);
  });

  it("keeps a video as a bookmark on an install with no fetcher", async () => {
    const created = await queued();
    const { tools } = toolsWith(null);

    await runImportJob(created.id, IMPORT_HANDLERS, tools, null);

    const after = await job(created.id);
    expect(after.result).toMatchObject({ readBy: "link", sourceText: null, namedSites: [] });
    expect(after.result?.note).toMatch(/cannot be read on this install/);
    expect(after.result?.draft).toMatchObject({ title: "TikTok video", sourceName: "TikTok" });
  });

  it("keeps a video the site refused as a bookmark, saying why, and does not try again", async () => {
    const created = await queued();
    const fetcher = fetcherSaying(refused("refused"));
    const { tools } = toolsWith(fetcher);

    expect(await runImportJob(created.id, IMPORT_HANDLERS, tools, null)).toEqual({ ack: true });

    const after = await job(created.id);
    expect(after.result).toMatchObject({ readBy: "link" });
    expect(after.result?.note).toMatch(/turned the app away/);
    expect(fetcher.asked).toHaveLength(1);
  });

  it("tries again when the fetcher failed, and keeps a bookmark on the last try", async () => {
    const created = await queued();
    const fetcher = fetcherSaying(refused("failed"));
    const { tools } = toolsWith(fetcher);

    const first = await runImportJob(created.id, IMPORT_HANDLERS, tools, null);
    expect(first).toMatchObject({ ack: false });
    // The queue brings the message back; by its last delivery the import gives the link back.
    await runImportJob(created.id, IMPORT_HANDLERS, tools, null);
    await runImportJob(created.id, IMPORT_HANDLERS, tools, null);
    expect(await runImportJob(created.id, IMPORT_HANDLERS, tools, null)).toEqual({ ack: true });

    const after = await job(created.id);
    expect(after.status).toBe("needs_review");
    expect(after.result?.note).toMatch(/after several tries/);
  });

  it("fetches the video when the model finds no recipe in a post the rule thought held one", async () => {
    const created = await queued();
    const said = {
      "subs.en-orig.vtt": "WEBVTT\n\nMix the butter and garlic, spread it on the bread.",
    };
    const fetcher = fetcherSaying(seen(POST_WITH_RECIPE), fetchedFiles(said), said);
    const { tools, binding } = toolsWith(fetcher, [
      chatAnswer({ ...READING, recipe: false, ingredients: [], steps: [] }),
      chatAnswer(READING),
    ]);

    await runImportJob(created.id, IMPORT_HANDLERS, tools, null);
    expect(await job(created.id)).toMatchObject({ status: "running", stage: "build" });
    await runImportJob(created.id, IMPORT_HANDLERS, tools, "build");

    // Not a bookmark: the video has not been fetched yet, so it is now.
    expect(await job(created.id)).toMatchObject({ status: "running", stage: "download" });
    await runImportJob(created.id, IMPORT_HANDLERS, tools, "download");
    await runImportJob(created.id, IMPORT_HANDLERS, tools, "build");

    const after = await job(created.id);
    expect(after.status).toBe("needs_review");
    expect(after.result?.readBy).toBe("ai");
    expect(after.result?.sourceText).toContain(
      "Mix the butter and garlic, spread it on the bread.",
    );
    expect(fetcher.asked).toEqual([url, `download ${url}`]);
    // The write-up twice: the post alone, then the post and the captions.
    expect(binding.calls).toHaveLength(2);
  });

  it("keeps a bookmark when the video is then refused, saying why", async () => {
    const created = await queued();
    const fetcher = fetcherSaying(seen(POST_WITH_RECIPE), {
      ok: false,
      ytDlp: "2026.11.23",
      reason: "sign_in",
      detail: "Sign in to confirm you are not a bot",
      milliseconds: 900,
    });
    const { tools } = toolsWith(fetcher, [
      chatAnswer({ ...READING, recipe: false, ingredients: [], steps: [] }),
    ]);

    await runImportJob(created.id, IMPORT_HANDLERS, tools, null);
    await runImportJob(created.id, IMPORT_HANDLERS, tools, "build");
    await runImportJob(created.id, IMPORT_HANDLERS, tools, "download");

    const after = await job(created.id);
    expect(after.result).toMatchObject({ readBy: "link", sourceText: POST_WITH_RECIPE });
    expect(after.result?.note).toMatch(/only be seen signed in/);
  });

  it("saves a bookmark as a recipe with a title and a link, and keeps no review record", async () => {
    const created = await queued();
    await runImportJob(created.id, IMPORT_HANDLERS, toolsWith(null).tools, null);
    const draft = (await job(created.id)).result?.draft;
    const api = signedIn(env, fixtureMember.email ?? "");

    const saved = await api.post("/recipes", {
      title: draft?.title,
      sourceUrl: draft?.sourceUrl,
      importJobId: created.id,
    });

    expect(saved.status).toBe(201);
    expect(await loadImportJob(db, created.id)).toMatchObject({ status: "completed" });
    const row = await db
      .prepare("SELECT review FROM import_jobs WHERE id = ?1")
      .bind(created.id)
      .first<{ review: string | null }>();
    expect(row?.review).toBeNull();
  });
});

describe("reading what a video has", () => {
  const url = `https://www.tiktok.com/@a_cook/video/${TT}`;
  const queued = () =>
    createImportJob(
      db,
      { kind: "video", sourceUrl: url, input: { url, platform: "tiktok" } },
      fixtureMember.id,
    );
  const job = async (id: string) => ImportJob.parse(await loadImportJob(db, id));
  const kept = async (id: string) => (await loadImportJobForRun(db, id))?.work;

  // Invented: what a video says, shows and writes.
  const SAID_ONE =
    "Garlic bread for soup night. You need 1 loaf crusty bread and 4 tbsp butter, soft.";
  const SAID_TWO =
    "Add 2 cloves garlic, crushed. Mix the butter and garlic. Bake at 400 until crisp.";
  const heard = (text: string, duration = 600) => ({
    text,
    transcription_info: { language: "en", duration },
  });
  const screenReading = (words: string) =>
    chatAnswer({ readable: true, sides: [words], unsure: [] });
  const SAID_READING: Reading = {
    ...READING,
    ingredients: [
      { section: null, line: "1 loaf crusty bread", doubt: null },
      { section: null, line: "4 tbsp butter, soft", doubt: null },
      { section: null, line: "2 cloves garlic, crushed", doubt: null },
    ],
  };

  /** Runs every stage the job asks for, in order, as the queue would. */
  async function runAll(id: string, tools: ImportTools) {
    const stages: (string | null)[] = [];
    for (let step = 0; step < 16; step++) {
      const at = await job(id);
      if (at.status !== "queued" && at.status !== "running") {
        break;
      }
      stages.push(at.stage);
      await runImportJob(id, IMPORT_HANDLERS, tools, at.stage);
    }
    return stages;
  }

  const toolsFor = (fetcher: FetcherTool, answers: unknown[]) => {
    const binding = standInBinding(answers);
    const tools: ImportTools = {
      fetch: (async () => {
        throw new Error("no network here");
      }) as unknown as typeof fetch,
      env,
      ai: createAiRunner(binding, {}),
      fetcher,
      send: async () => {},
    };
    return { binding, tools };
  };

  it("listens to each piece of audio in turn, reads the screen, and writes it up from all of it", async () => {
    const created = await queued();
    const files = { "audio-00.mp3": "ID3 one", "audio-01.mp3": "ID3 two", "frame-1.jpg": "jpeg" };
    const fetcher = fetcherSaying(seen(POST_ELSEWHERE), fetchedFiles(files), files);
    const { tools, binding } = toolsFor(fetcher, [
      heard(SAID_ONE),
      heard(SAID_TWO, 120),
      screenReading("Garlic Bread"),
      chatAnswer(SAID_READING),
    ]);

    const stages = await runAll(created.id, tools);

    expect(stages).toEqual([null, "download", "listen:1", "listen:2", "frames", "build"]);
    const after = await job(created.id);
    expect(after.status).toBe("needs_review");
    expect(after.result?.readBy).toBe("ai");
    expect(after.result?.sourceText).toContain("Post text:\nJust another easy dinner");
    expect(after.result?.sourceText).toContain(`Said in the video:\n${SAID_ONE}\n${SAID_TWO}`);
    expect(after.result?.sourceText).toContain("Words on screen:\nGarlic Bread");
    // Every ingredient line came from what was said, not from anything written: each is marked.
    const heardOnly = after.result?.draft.doubts.filter((doubt) => doubt.why.startsWith("Heard"));
    expect(heardOnly?.map((doubt) => doubt.where)).toEqual([
      "ingredient:0",
      "ingredient:1",
      "ingredient:2",
    ]);
    // The pieces were sent to the speech model one at a time, each to be written down.
    const whisper = binding.calls.filter((call) => call.model.includes("whisper"));
    expect(whisper).toHaveLength(2);
    // Each call is in the import's record, the listening with the seconds it heard.
    const calls = (await kept(created.id))?.calls ?? [];
    // A recipe that was said has its steps written, not copied (decision 15).
    // Its method is asked for after the write-up, in a call of its own.
    expect(calls.filter((call) => call.task === "build").map((call) => call.prompt)).toEqual([
      VIDEO_BUILD_PROMPT.version,
      METHOD_PROMPT.version,
    ]);
    expect(binding.methodCalls).toHaveLength(1);
    const record = calls.map((call) => [call.task, call.audioSeconds ?? null]);
    expect(record.slice(0, 3)).toEqual([
      ["listen", 600],
      ["listen", 120],
      ["read", null],
    ]);
    // The write-up and its method, and which of the household's own organizers
    // fit, asked beside the write-up: their order depends on which ends first.
    expect(record.slice(3).map(([task]) => task)).toEqual(
      expect.arrayContaining(["build", "build", "details"]),
    );
    expect(record).toHaveLength(6);
  });

  it("reads the captions on the video, and listens to nothing", async () => {
    const created = await queued();
    const vtt = `WEBVTT\n\n00:00.000 --> 00:05.000\n${SAID_ONE}\n\n00:05.000 --> 00:09.000\n${SAID_TWO}\n`;
    const files = { "subs.en-orig.vtt": vtt };
    const fetcher = fetcherSaying(seen(POST_ELSEWHERE), fetchedFiles(files), files);
    const { tools, binding } = toolsFor(fetcher, [chatAnswer(SAID_READING)]);

    expect(await runAll(created.id, tools)).toEqual([null, "download", "build"]);

    const after = await job(created.id);
    expect(after.result?.sourceText).toContain(`Captions on the video:\n${SAID_ONE}\n${SAID_TWO}`);
    expect(binding.calls.some((call) => call.model.includes("whisper"))).toBe(false);
  });

  it("goes on from the piece that failed when it is tried again", async () => {
    const created = await queued();
    const files = { "audio-00.mp3": "ID3 one", "audio-01.mp3": "ID3 two" };
    const fetcher = fetcherSaying(seen(POST_ELSEWHERE), fetchedFiles(files), files);
    const { tools, binding } = toolsFor(fetcher, [
      heard(SAID_ONE),
      new Error("3040: Capacity temporarily exceeded, please try again."),
      heard(SAID_TWO),
      chatAnswer(SAID_READING),
    ]);

    await runImportJob(created.id, IMPORT_HANDLERS, tools, null);
    await runImportJob(created.id, IMPORT_HANDLERS, tools, "download");
    await runImportJob(created.id, IMPORT_HANDLERS, tools, "listen:1");
    expect(await runImportJob(created.id, IMPORT_HANDLERS, tools, "listen:2")).toMatchObject({
      ack: false,
    });
    await runImportJob(created.id, IMPORT_HANDLERS, tools, "listen:2");
    await runImportJob(created.id, IMPORT_HANDLERS, tools, "build");

    expect(await job(created.id)).toMatchObject({ status: "needs_review" });
    // The first piece was written down once; only the second was asked for again.
    const pieces = binding.calls
      .filter((call) => call.model.includes("whisper"))
      .map((call) => atob(String(call.inputs.audio)));
    expect(pieces).toEqual(["ID3 one", "ID3 two", "ID3 two"]);
  });

  it("says when only the first hour of a long video was listened to", async () => {
    const created = await queued();
    const files = { "audio-00.mp3": "ID3 one" };
    const cut = { ...fetchedFiles(files), cut: true } as FetcherDownload;
    const fetcher = fetcherSaying(seen(POST_ELSEWHERE), cut, files);
    const { tools } = toolsFor(fetcher, [heard(SAID_ONE), chatAnswer(SAID_READING)]);

    await runAll(created.id, tools);

    const doubts = (await job(created.id)).result?.draft.doubts ?? [];
    expect(doubts).toContainEqual({ where: "title", why: CUT_DOUBT });
  });

  it("writes up a recipe told in sentences in the post, from a video with only a joke on screen", async () => {
    // The gate run, 11 Dec 2026: the post held the whole recipe as a paragraph, the
    // rule (which looks for ingredient lines) said no, the video was fetched, and
    // the write-up, told only of "the video", answered that there was no recipe.
    const prose =
      "Cheesy bean bake 🙌\n\nWarm 1 tbsp oil in a pan, soften 1 chopped onion, then stir in 2 cans of beans and 1 cup of grated cheese. Bake at 200°C for 20 minutes. #dinner";
    expect(postHasRecipe(prose)).toBe(false);
    const created = await queued();
    const files = { "frame-1.jpg": "one" };
    const fetcher = fetcherSaying(seen(prose), fetchedFiles(files), files);
    const { tools, binding } = toolsFor(fetcher, [
      screenReading("Him: home in 20\nMe:"),
      chatAnswer(READING),
    ]);

    await runAll(created.id, tools);

    expect((await job(created.id)).result?.readBy).toBe("ai");
    const asked = binding.calls.find(
      (call) =>
        (call.inputs as { messages?: { content?: unknown }[] }).messages?.[0]?.content ===
        VIDEO_BUILD_PROMPT.system,
    );
    expect(JSON.stringify(asked?.inputs)).toContain("Warm 1 tbsp oil in a pan");
    // What it is told: the posted text counts, a recipe in sentences included.
    expect(VIDEO_BUILD_PROMPT.version).toBe("build-video-2");
    expect(VIDEO_BUILD_PROMPT.system).toContain(
      "only if none of the material holds a recipe: not what was said, the captions, the words on screen or the posted text",
    );
    expect(METHOD_PROMPT.system).toContain("the method may be written out in the posted text");
  });

  it("shows a model that will not take every picture at once one picture at a time", async () => {
    const created = await queued();
    const files = { "frame-1.jpg": "one", "frame-2.jpg": "two" };
    const fetcher = fetcherSaying(seen(POST_ELSEWHERE), fetchedFiles(files), files);
    const { tools, binding } = toolsFor(fetcher, [
      new Error("3006: Request is too large"),
      screenReading("Garlic Bread"),
      screenReading("Bake at 400"),
      chatAnswer(SAID_READING),
    ]);

    await runAll(created.id, tools);

    const read = binding.calls.filter((call) => {
      const asked = call.inputs as { response_format?: { json_schema?: { name?: string } } };
      return asked.response_format?.json_schema?.name === "screen_reading";
    });
    expect(read).toHaveLength(3);
    expect((await job(created.id)).result?.sourceText).toContain(
      "Words on screen:\nGarlic Bread\n\nBake at 400",
    );
    // Nothing was said: its steps are written from the words on screen all the same (decision 15).
    const calls = (await kept(created.id))?.calls ?? [];
    expect(calls.find((call) => call.task === "build")?.prompt).toBe(VIDEO_BUILD_PROMPT.version);
  });
});
