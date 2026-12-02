import { AiLogResponse, type AiModelsResponse } from "@recipeflare/schema";
import { fixtureAiLog, fixtureAiModels } from "@recipeflare/schema/fixtures";
import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderAt } from "../test-utils";
import { callName, jobName, modelName, periodCostWords, sumSentence } from "./report/aiLogWords";

afterEach(() => {
  cleanup();
});

/** The API as the log page sees it. */
function fakeApi(log: AiLogResponse | Response, models?: AiModelsResponse) {
  const asked: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const path = new URL(String(input), "http://localhost").pathname.replace("/api/v1", "");
      asked.push(path);
      if (path === "/ai/log") {
        return log instanceof Response ? log.clone() : Response.json(log);
      }
      if (path === "/ai/models" && models) {
        return Response.json(models);
      }
      return Response.json({ items: [] });
    }),
  );
  return asked;
}

describe("the AI log's words", () => {
  it("call a job by what it does, and a model by its own name", () => {
    expect(jobName("read")).toBe("Reading a card");
    expect(jobName("organize")).toBe("Suggesting organizers");
    // A job the app does not know yet is called by its name, not left out.
    expect(jobName("summarise")).toBe("summarise");
    expect(modelName("@cf/example/card-reader-1")).toBe("card-reader-1");
    expect(callName({ prompt: "build-2", model: "@cf/example/recipe-writer-2" })).toBe(
      "Writing a recipe up, with recipe-writer-2",
    );
    expect(callName({ prompt: null, model: "a-model" })).toBe("Connection check, with a-model");
  });

  it("say how many calls, the usual time, the slowest, and what went wrong", () => {
    const sum = {
      job: "read",
      model: "m",
      calls: 52,
      failed: 2,
      cutShort: 7,
      medianMs: 6200,
      slowestMs: 184000,
      neurons: 1900,
      uncosted: 2,
    };

    expect(sumSentence(sum)).toBe(
      "52 calls. Usually 6 seconds; the slowest took 3 minutes. 7 ran to their limit and were kept. 2 failed. They cost 1,900 Neurons ($0.021). 2 calls whose cost is not known are not counted.",
    );
    expect(
      sumSentence({ ...sum, calls: 1, failed: 0, cutShort: 1, medianMs: 8800, uncosted: 0 }),
    ).toBe(
      "1 call. It took 9 seconds. 1 ran to its limit and was kept. It cost 1,900 Neurons ($0.021).",
    );
    expect(sumSentence({ ...sum, failed: 0, cutShort: 0, neurons: 0, uncosted: 52 })).toBe(
      "52 calls. Usually 6 seconds; the slowest took 3 minutes. 52 calls whose cost is not known are not counted.",
    );
  });

  it("says what the period cost, beside the free allowance", () => {
    expect(periodCostWords({ neurons: 41_200, uncosted: 0 })).toBe(
      "Together they cost 41,200 Neurons ($0.45). Workers AI gives an account 10,000 Neurons a day at no charge.",
    );
    expect(periodCostWords({ neurons: 0, uncosted: 3 })).toBe(
      "3 calls whose cost is not known are not counted. Workers AI gives an account 10,000 Neurons a day at no charge.",
    );
  });
});

describe("the AI log", () => {
  it("holds sample data the schema accepts", () => {
    expect(AiLogResponse.safeParse(fixtureAiLog).success).toBe(true);
  });

  it("is reached from Manage", async () => {
    fakeApi(fixtureAiLog);
    await renderAt("/manage");

    const link = await screen.findByRole("link", { name: /AI log/ });

    expect(link.getAttribute("href")).toBe("/manage/ai-log");
  });

  it("says how long each job has been taking with each model", async () => {
    fakeApi(fixtureAiLog);
    await renderAt("/manage/ai-log");

    const jobs = within(await screen.findByRole("list", { name: "By job" }));
    expect(jobs.getAllByRole("listitem").map((item) => item.firstChild?.textContent)).toEqual([
      "Reading a card, with card-reader-1",
      "Writing a recipe up, with recipe-writer-2",
      "Suggesting organizers, with recipe-writer-2",
      "Reading ingredient lines, with recipe-writer-2",
      "Translating, with recipe-writer-2",
    ]);
    expect(
      jobs.getByText(/^52 calls\. Usually 6 seconds; the slowest took 3 minutes\./),
    ).toBeTruthy();
    expect(screen.getByText("131 calls")).toBeTruthy();
  });

  it("calls a model by its own name, once it knows it", async () => {
    fakeApi(fixtureAiLog, fixtureAiModels);
    await renderAt("/manage/ai-log");

    const jobs = within(await screen.findByRole("list", { name: "By job" }));

    expect(await jobs.findByText("Reading a card, with Card Reader 1")).toBeTruthy();
    expect(jobs.getByText("Writing a recipe up, with Recipe Writer 2")).toBeTruthy();
  });

  it("lists the slowest calls, and the latest that failed with why", async () => {
    fakeApi(fixtureAiLog);
    await renderAt("/manage/ai-log");

    const slowest = within(await screen.findByRole("list", { name: "Slowest" }));
    expect(slowest.getAllByRole("listitem")[0]?.textContent).toContain(
      "3 minutes · Reading a card, with card-reader-1",
    );
    expect(slowest.getByText(/Ran to its limit; what was whole was kept\./)).toBeTruthy();
    const failures = within(screen.getByRole("list", { name: "Latest that failed" }));
    expect(failures.getByText(/The model took too long to answer\./)).toBeTruthy();
    // Where a cut-off answer stopped is said; nothing of a card's words is there to say.
    expect(failures.getByText(/stopped in "sides"/)).toBeTruthy();
  });

  it("says there is nothing yet when no model has been asked", async () => {
    fakeApi({ ...fixtureAiLog, calls: 0, sums: [], slowest: [], failures: [] });
    await renderAt("/manage/ai-log");

    expect(await screen.findByRole("heading", { name: "No AI calls yet" })).toBeTruthy();
  });

  it("says when the log could not be loaded, and offers to try again", async () => {
    fakeApi(Response.json({ error: { code: "server", message: "Broken" } }, { status: 500 }));
    await renderAt("/manage/ai-log");

    expect(await screen.findByRole("heading", { name: "Could not load the log" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});
