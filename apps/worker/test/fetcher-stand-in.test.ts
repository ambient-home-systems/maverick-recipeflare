import { env } from "cloudflare:workers";
import { ImportJob } from "@recipeflare/schema";
import { fixtureMember } from "@recipeflare/schema/fixtures";
import { beforeAll, describe, expect, it } from "vitest";
import { createAiRunner } from "../src/ai/runner";
import { STAND_IN_HEARD, standInBinding as scriptedModel } from "../src/ai/standIn";
import { createImportJob, loadImportJob, loadImportJobForRun } from "../src/db/importJobs";
import type { FetcherTool } from "../src/fetcher";
import { fetcherFor } from "../src/fetcher";
import { STAND_IN_POST, STAND_IN_SAID, standInFetcher } from "../src/fetcher/standIn";
import { IMPORT_HANDLERS } from "../src/imports/handlers";
import { type ImportTools, runImportJob } from "../src/imports/runner";
import { seedLists } from "./helpers";

const db = env.DB;

beforeAll(async () => {
  await seedLists(db);
});

describe("the stand-in fetcher", () => {
  const standIn = { FETCHER_MODE: "stand-in" };

  it("is used on localhost, and in a queue run, only when FETCHER_MODE says so", () => {
    expect(fetcherFor(standIn, "http://localhost:8787/api/v1/fetcher/check")).toBe(standInFetcher);
    expect(fetcherFor(standIn)).toBe(standInFetcher);
    expect(fetcherFor({}, "http://localhost:8787/")).toBeNull();
  });

  it("is refused off localhost: the install is taken to have no fetcher", () => {
    expect(fetcherFor(standIn, "https://recipes.example.com/api/v1/fetcher/check")).toBeNull();
  });
});

describe("a video import with the stand-in fetcher and the stand-in model", () => {
  const tools: ImportTools = {
    fetch: (async () => {
      throw new Error("no network here");
    }) as unknown as typeof fetch,
    env,
    ai: createAiRunner(scriptedModel, {}),
    fetcher: standInFetcher,
    send: async () => {},
  };

  /** What the job kept of what it asked the fetcher. */
  const fetchesOf = async (id: string) =>
    ((await loadImportJobForRun(db, id))?.work.fetches ?? []).map(({ what, reached, failed }) => ({
      what,
      reached,
      ...(failed ? { failed } : {}),
    }));

  async function importOf(url: string, fetcher: FetcherTool | null = standInFetcher) {
    const created = await createImportJob(
      db,
      { kind: "video", sourceUrl: url, input: { url, platform: "tiktok" } },
      fixtureMember.id,
    );
    const stages: (string | null)[] = [];
    for (let turn = 0; turn < 12; turn++) {
      const at = ImportJob.parse(await loadImportJob(db, created.id));
      if (at.status !== "queued" && at.status !== "running") {
        return { job: at, stages };
      }
      stages.push(at.stage);
      await runImportJob(created.id, IMPORT_HANDLERS, { ...tools, fetcher }, at.stage);
    }
    throw new Error("the import did not finish");
  }

  it("writes a recipe up from a post text that holds one, downloading nothing", async () => {
    const { job, stages } = await importOf(
      "https://www.tiktok.com/@standin/video/7400000000000000101",
    );

    expect(stages).toEqual([null, "build"]);
    expect(job.status).toBe("needs_review");
    // What it asked the fetcher is kept with it, for the report to say what the Container's time cost.
    expect(await fetchesOf(job.id)).toEqual([{ what: "probe", reached: true }]);
    expect(job.result).toMatchObject({ readBy: "ai", sourceText: STAND_IN_POST, issues: [] });
    expect(job.result?.draft).toMatchObject({
      title: "Stand-in toast",
      sourceName: "A stand-in cook",
    });
    expect(job.result?.draft.ingredientSections[0]?.items.map((item) => item.originalText)).toEqual(
      ["2 slices bread", "1 tbsp butter", "1 pinch salt"],
    );
  });

  it("listens to and reads a video whose recipe is only said, marking what was only heard", async () => {
    const { job, stages } = await importOf(
      "https://www.tiktok.com/@said_only/video/7400000000000000102",
    );

    expect(stages).toEqual([null, "download", "listen:1", "frames", "build"]);
    expect(job.status).toBe("needs_review");
    expect(await fetchesOf(job.id)).toEqual([
      { what: "probe", reached: true },
      { what: "download", reached: true },
    ]);
    expect(job.result?.sourceText).toBe(
      `Post text:\n${STAND_IN_SAID}\n\nSaid in the video:\n${STAND_IN_HEARD}\n\nWords on screen:\nToast for one`,
    );
    expect(job.result?.draft.title).toBe("Toast for one");
    expect(job.result?.draft.ingredientSections[0]?.items.map((item) => item.originalText)).toEqual(
      ["2 slices bread", "1 tbsp butter"],
    );
    expect(job.result?.draft.stepSections[0]?.steps.map((step) => step.text)).toEqual([
      "Toast the bread.",
      "Spread the butter on it.",
    ]);
    expect(job.result?.draft.doubts.map((doubt) => doubt.where)).toEqual([
      "ingredient:0",
      "ingredient:1",
    ]);
  });

  it("keeps a refused link as a bookmark", async () => {
    const { job, stages } = await importOf(
      "https://www.tiktok.com/@refused/video/7400000000000000103",
    );

    expect(stages).toEqual([null]);
    expect(job.status).toBe("needs_review");
    expect(job.result).toMatchObject({ readBy: "link", sourceText: null });
    // The Container was up to be turned away.
    expect(await fetchesOf(job.id)).toEqual([{ what: "probe", reached: true, failed: "refused" }]);
  });

  it("keeps nothing for an install with no fetcher, and no Container time for one that was not reached", async () => {
    const none = await importOf(
      "https://www.tiktok.com/@nofetcher/video/7400000000000000104",
      null,
    );
    expect(none.job.result).toMatchObject({ readBy: "link" });
    expect(await fetchesOf(none.job.id)).toEqual([]);

    const unreachable: FetcherTool = {
      ...standInFetcher,
      async probe() {
        return {
          probe: {
            ok: false,
            ytDlp: "unknown",
            milliseconds: 0,
            reason: "unavailable",
            detail: "Not here",
          },
          startedIn: null,
        };
      },
    };
    // Unavailable is tried again until the last attempt, then kept as a link.
    const { job } = await importOf(
      "https://www.tiktok.com/@unreached/video/7400000000000000105",
      unreachable,
    );
    const fetches = await fetchesOf(job.id);
    expect(fetches.length).toBeGreaterThan(0);
    expect(fetches.every((fetch) => !fetch.reached && fetch.failed === "unavailable")).toBe(true);
  });
});
