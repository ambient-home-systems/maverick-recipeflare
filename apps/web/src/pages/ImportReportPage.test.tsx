import {
  type AiModelsResponse,
  type ImportReport,
  ImportReport as ReportSchema,
} from "@recipeflare/schema";
import { fixtureAiModels, fixtureImportReport } from "@recipeflare/schema/fixtures";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderAt } from "../test-utils";

afterEach(() => {
  cleanup();
});

type Call = { method: string; path: string; body: unknown };

/** The API as the report page sees it. `compare` answers a press of a compare button. */
function fakeApi(
  report: ImportReport | Response,
  compare: Response = Response.json({ started: 3, waiting: 0 }, { status: 202 }),
  /** The sets of models, when the server can say what they are called. */
  models?: AiModelsResponse,
) {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input), "http://localhost").pathname.replace("/api/v1", "");
      const method = init?.method ?? "GET";
      calls.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : null });
      if (path === "/imports/report") {
        return report instanceof Response ? report.clone() : Response.json(report);
      }
      if (path === "/imports/compare" && method === "POST") {
        return compare.clone();
      }
      if (path === "/ai/models" && models) {
        return Response.json(models);
      }
      // The lists the Manage index counts, when a test starts there.
      return Response.json({ items: [] });
    }),
  );
  return calls;
}

const plain: ImportReport = { ...fixtureImportReport, compareWith: [] };
/** An import's row under "Each import", once the report has arrived. */
const row = async (title: string) => {
  const list = within(await screen.findByRole("list", { name: "Each import" }));
  const item = (await list.findByText(title)).closest("li");
  if (!item) {
    throw new Error(`no row for ${title}`);
  }
  return within(item);
};

describe("the import report", () => {
  it("is reached from Manage", async () => {
    fakeApi(plain);
    await renderAt("/manage");

    const link = await screen.findByRole("link", { name: /Import report/ });

    expect(link.getAttribute("href")).toBe("/manage/import-report");
  });

  it("calls each set of models by its models' own names, once it knows them", async () => {
    fakeApi(fixtureImportReport, undefined, fixtureAiModels);
    await renderAt("/manage/import-report");

    const cookies = await row("Cardamom Sugar Cookies");

    expect(
      await cookies.findByText(
        "As you saved it, from the draft by Card Reader 1 + Recipe Writer 2: 1 change.",
      ),
    ).toBeTruthy();
    expect(
      await screen.findByRole("button", { name: "Run again with Card Reader 1" }),
    ).toBeTruthy();
    // The name a set is kept by is what is sent.
    expect(screen.queryByRole("button", { name: "Run again with gemma" })).toBeNull();
  });

  it("holds sample data the schema accepts", () => {
    expect(ReportSchema.safeParse(fixtureImportReport).success).toBe(true);
  });

  it("says, for each saved import, what review changed", async () => {
    fakeApi(plain);
    await renderAt("/manage/import-report");

    await screen.findByRole("heading", { name: "Import report" });
    const cookies = await row("Cardamom Sugar Cookies");
    // Its title leads to the recipe, and the card keeps its number.
    expect(cookies.getByRole("link").getAttribute("href")).toBe("/recipes/cardamom-sugar-cookies");
    expect(cookies.getByText(/Photographed card 4/)).toBeTruthy();
    expect(
      cookies.getByText("As you saved it, from the draft by standard: 1 change."),
    ).toBeTruthy();
    expect(
      cookies.getByText("1 amount was corrected that the import had not doubted."),
    ).toBeTruthy();

    // A video says how long its fetcher was up, beside what the AI took.
    expect(
      (await row("Meat Loaf")).getByText(
        /The AI took 38 seconds .* The video fetcher was up 3 minutes: at most \$0\.00068/,
      ),
    ).toBeTruthy();

    // A link no model read says so by naming none.
    expect(
      (await row("Buttermilk Pancakes")).getByText("As you saved it: No changes."),
    ).toBeTruthy();
    // One saved before the record was kept, whose recipe is gone, has no link and says both.
    const toast = await row("Cinnamon Toast");
    expect(toast.queryByRole("link")).toBeNull();
    expect(toast.getByText("This recipe has since been deleted.")).toBeTruthy();
    expect(toast.getByText("Saved before changes were recorded.")).toBeTruthy();
  });

  it("lists every video, saved or not, by platform, and copies them as a table with no links", async () => {
    fakeApi(plain);
    const written: string[] = [];
    vi.stubGlobal("navigator", {
      ...navigator,
      clipboard: { writeText: (text: string) => Promise.resolve(void written.push(text)) },
    });
    await renderAt("/manage/import-report");

    const byPlatform = within(await screen.findByRole("list", { name: "By platform" }));
    expect(
      byPlatform.getByText("1 video. 1 draft. 1 of 1 draft saved within minor fixes."),
    ).toBeTruthy();
    expect(byPlatform.getByText("1 video. 1 bookmark.")).toBeTruthy();
    expect(byPlatform.getByText("1 video. 1 failed.")).toBeTruthy();

    const each = within(screen.getByRole("list", { name: "Each video" }));
    expect(each.getByText("TikTok · From post text, said and on screen")).toBeTruthy();
    expect(each.getByText("Draft, saved. 1 change, minor fixes.")).toBeTruthy();
    // A bookmark says why it is one.
    expect(
      each.getByText(
        "Bookmark, waiting in review: No recipe could be read from the post's text, which is beside it.",
      ),
    ).toBeTruthy();
    // Its own words end the sentence: no second full stop.
    expect(each.getByText(/^Failed: The site could not be reached.*later\.$/)).toBeTruthy();
    // Numbered as the table numbers them; a saved one opens its recipe, a waiting one its review.
    expect(
      each.getAllByRole("listitem").map((item) => item.textContent?.match(/^\d+\./)?.[0]),
    ).toEqual(["1.", "2.", "3."]);
    const links = each.getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(links).toHaveLength(2);
    expect(links.some((href) => /^\/recipes\//.test(href ?? ""))).toBe(true);
    expect(links.some((href) => /^\/imports\/.+\/review$/.test(href ?? ""))).toBe(true);
    // A bookmark is not said to be read from anything.
    expect(each.queryByText(/From nothing/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Copy as a table" }));

    expect(
      await screen.findByText(
        "Copied as a table, with a column left for workarounds. It holds no links.",
      ),
    ).toBeTruthy();
    expect(written[0]?.split("\n")[0]).toBe(
      "| # | Platform | Recipe | Read from | Reached review as | Changes in review | Workaround |",
    );
    expect(written[0]).toContain(
      "| 3 | TikTok | Meat Loaf | post text, said and on screen | Draft, saved | 1 change, minor fixes |  |",
    );
    expect(written[0]).not.toMatch(/https?:/);
  });

  it("shows each run with another profile under its import: done, under way, or failed", async () => {
    fakeApi(plain);
    await renderAt("/manage/import-report");

    await screen.findByRole("heading", { name: "Import report" });
    expect(
      (await row("Cardamom Sugar Cookies")).getByText("Run again with gemma: 4 changes."),
    ).toBeTruthy();
    expect((await row("Lemony Red Lentil Soup")).getByText("Reading it again")).toBeTruthy();
    expect(
      (await row("Sunday Beef and Bean Chili")).getByText(
        "Could not be compared. The model took too long to answer.",
      ),
    ).toBeTruthy();
  });

  it("says which import was typed in by hand, and how other profiles did on it", async () => {
    fakeApi(plain);
    await renderAt("/manage/import-report");

    const chicken = await row("Roast Chicken with Lemon and Thyme");

    expect(chicken.getByText("Typed in by hand.")).toBeTruthy();
    expect(chicken.getByText(/Nothing could be read from it with standard/)).toBeTruthy();
    // Run again, the same models fail on it again and another set reads it.
    expect(
      chicken.getByText("Could not be compared. Nothing could be read from the photo."),
    ).toBeTruthy();
    expect(chicken.getByText("Run again with gemma: 2 changes.")).toBeTruthy();
  });

  it("adds the report up: the cook's reviews, then each profile", async () => {
    fakeApi(plain);
    await renderAt("/manage/import-report");

    const sums = within(await screen.findByRole("list", { name: "Added up" }));
    expect(sums.getAllByRole("listitem").map((item) => item.firstChild?.textContent)).toEqual([
      "As you saved them",
      "Run again with gemma",
      "Run again with qwen",
      "Run again with standard",
    ]);
    // Five imports have a record: 1 + 1 + 0 + 5 + 0 changes. One more was typed in by hand.
    const own = sums.getByText(/^5 imports\. 7 changes, 1\.4 each\./).textContent;
    expect(own).toContain("1 could not be read and was typed in by hand.");
    // The fetcher's time is a video's alone, and is averaged over the videos.
    expect(own).toContain(
      "For each video the fetcher was up 3 minutes: at most $0.00068 past what Workers Paid includes.",
    );
  });

  it("offers nothing to compare with unless the report names profiles", async () => {
    fakeApi(plain);
    await renderAt("/manage/import-report");

    await row("Cardamom Sugar Cookies");
    expect(screen.queryByRole("heading", { name: "Compare models" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Run again with/ })).toBeNull();
  });

  it("starts runs with the profile pressed, and says how many", async () => {
    const calls = fakeApi(fixtureImportReport);
    await renderAt("/manage/import-report");

    fireEvent.click(await screen.findByRole("button", { name: "Run again with gemma" }));

    expect(await screen.findByText(/^Started 3 runs with gemma\./)).toBeTruthy();
    expect(calls.find((call) => call.method === "POST")).toMatchObject({
      path: "/imports/compare",
      body: { profile: "gemma" },
    });
    // The report is asked for again, to show the runs.
    await waitFor(() =>
      expect(calls.filter((call) => call.path === "/imports/report").length).toBeGreaterThan(1),
    );
  });

  it("says so when every card already has a run with that profile", async () => {
    fakeApi(fixtureImportReport, Response.json({ started: 0, waiting: 0 }, { status: 202 }));
    await renderAt("/manage/import-report");

    fireEvent.click(await screen.findByRole("button", { name: "Run again with qwen" }));

    expect(
      await screen.findByText("Nothing to start: every saved card already has a run with qwen."),
    ).toBeTruthy();
  });

  it("says why when the runs are refused", async () => {
    fakeApi(
      fixtureImportReport,
      Response.json(
        { error: { code: "compare_off", message: "Comparing models is not switched on here" } },
        { status: 403 },
      ),
    );
    await renderAt("/manage/import-report");

    fireEvent.click(await screen.findByRole("button", { name: "Run again with gemma" }));

    expect(
      await screen.findByText(
        "The runs could not be started. Comparing models is not switched on here.",
      ),
    ).toBeTruthy();
  });

  it("says there is nothing yet when no import has been saved", async () => {
    fakeApi({ cards: [], unsavedVideos: [], compareWith: ["standard"] });
    await renderAt("/manage/import-report");

    expect(await screen.findByRole("heading", { name: "No imports saved yet" })).toBeTruthy();
    // With nothing saved there is nothing to run again.
    expect(screen.queryByRole("button", { name: /Run again with/ })).toBeNull();
  });

  it("says when the report could not be loaded, and offers to try again", async () => {
    fakeApi(Response.json({ error: { code: "server", message: "Broken" } }, { status: 500 }));
    await renderAt("/manage/import-report");

    expect(await screen.findByRole("heading", { name: "Could not load the report" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});
